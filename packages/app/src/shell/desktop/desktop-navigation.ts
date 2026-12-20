import type { ChannelView, CommunityView, SpaceRef } from "@colibri-social/sdk";
import { createSignal } from "solid-js";
import { channelSlug, skeyOf, spaceKey } from "../../data/ids";
import type { DataStore, SpaceData } from "../../data/store";
import { displayOrder } from "../text-channel";
import {
	type ConversationTarget,
	conversationIndex,
	conversationOrder,
	mainConversation,
	readableText,
} from "./conversation-order";
import type { DesktopRoute } from "./desktop-route";
import type { DesktopStack } from "./desktop-stack";

export type Direction = -1 | 1;
export type Filter = "all" | "unread" | "mentions";

const orderedChannels = (space: SpaceData) => {
	return displayOrder(space.channels.value() ?? [], space.categories.value());
};

export type Destination = {
	origin: DesktopRoute;
	community: CommunityView;
	chat: ConversationTarget;
	threadRef?: SpaceRef;
};

export const createDesktopNavigation = (
	data: DataStore,
	stack: DesktopStack,
	rail: {
		followChannel: () => void;
		pendingSpace: () => string | undefined;
		selectSpace: (
			target: Pick<CommunityView, "did">,
			commit?: () => void,
		) => void;
	},
) => {
	const [switcherOpen, setSwitcherOpen] = createSignal(false);

	const navigate = ({ origin, chat, community, threadRef }: Destination) => {
		const switchingSpace = chat.space !== origin.root.space;

		// Access can change during the preview or the Space rail animation.
		const open = () => {
			const channel = data.space(community).channelBySlug(chat.channel);

			if (!channel || !readableText(channel)) return;

			if (threadRef) {
				const thread = data.threads.find(threadRef);

				if (!thread || thread.viewer.canRead === false) return;
			}

			stack.navigator.push(chat);

			if (switchingSpace) rail.followChannel();
		};

		if (switchingSpace) rail.selectSpace(community, open);
		else open();
	};

	const select = (community: CommunityView, channel?: ChannelView) => {
		if (!channel) return rail.selectSpace(community);

		navigate({
			origin: stack.route(),
			community,
			chat: {
				kind: "chat",
				space: spaceKey(community),
				channel: channelSlug(channel),
				channelType: channel.type,
			},
		});
	};

	const destinations = () => {
		const current = stack.route().root.space;
		const spaces = [...(data.communities.value() ?? [])];

		spaces.sort(
			(a, b) => Number(b.did === current) - Number(a.did === current),
		);

		return spaces.flatMap((community) => [
			{ community, channel: undefined },
			...orderedChannels(data.space(community))
				.filter(readableText)
				.map((channel) => ({ community, channel })),
		]);
	};

	const moveSpace = (direction: Direction) => {
		const communities = data.communities.value() ?? [];

		const active = rail.pendingSpace() ?? stack.route().root.space;
		const index = communities.findIndex((item) => spaceKey(item) === active);

		if (index < 0 || communities.length < 2) return;

		const target =
			communities[
				(index + direction + communities.length) % communities.length
			];

		rail.selectSpace(target);
	};

	const nextChannel = (
		direction: Direction,
		filter: Filter,
		preview?: ConversationTarget,
	) => {
		const origin = stack.route();
		const chat = preview ?? mainConversation(origin);
		const activeSpace = chat?.space ?? origin.root.space;
		const communities = data.communities.value() ?? [];
		const current = communities.find((item) => spaceKey(item) === activeSpace);

		if (!current) return;

		// Keep the current row as the starting point even if it is muted or already read.
		const scope = filter === "all" ? [current] : communities;

		const rows = scope.flatMap((community) =>
			conversationOrder(data, data.space(community), origin.pane),
		);

		const anchor = conversationIndex(rows, chat);

		const start = anchor < 0 && direction === -1 ? rows.length : anchor;

		for (let step = 1; step <= rows.length; step++) {
			const index = (start + direction * step + rows.length) % rows.length;

			if (index === anchor) break;

			const { space, channel, state } = rows[index];
			const key = spaceKey(space.community);

			if (!readableText(channel) || state?.thread.viewer.canRead === false) {
				continue;
			}

			if (filter !== "all") {
				if (
					data.spaceNotifications.isMuted(key) ||
					data.isMuted(channel.space) ||
					(state && data.isMuted(state.thread.space))
				) {
					continue;
				}

				const unread = state
					? { hasUnread: state.unread, mentions: state.mentions }
					: space.unread(channelSlug(channel));

				if (filter === "mentions" ? !unread.mentions : !unread.hasUnread) {
					continue;
				}
			}

			const destination = {
				space: key,
				channel: channelSlug(channel),
				channelType: channel.type,
			};

			return {
				origin,
				community: space.community,
				threadRef: state?.thread.space,
				chat: state
					? {
							kind: "thread",
							...destination,
							thread: skeyOf(state.thread.space),
							presentation: "full",
						}
					: { kind: "chat", ...destination },
			} satisfies Destination;
		}
	};

	return {
		moveSpace,
		nextChannel,
		navigate,
		followChannel: rail.followChannel,
		pendingSpace: rail.pendingSpace,
		quickSwitcher: {
			open: switcherOpen,
			show: () => setSwitcherOpen(true),
			close: () => setSwitcherOpen(false),
			destinations,
			select,
		},
	};
};

export type DesktopNavigation = ReturnType<typeof createDesktopNavigation>;
