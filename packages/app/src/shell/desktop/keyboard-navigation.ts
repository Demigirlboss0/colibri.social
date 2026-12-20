import { batch, createSignal, onCleanup } from "solid-js";
import { openSettings } from "../../native/settings-shortcut";
import type { DesktopShell } from "./context";
import { mainConversation } from "./conversation-order";
import type {
	DesktopNavigation,
	Destination,
	Direction,
	Filter,
} from "./desktop-navigation";
import { isCovered } from "./desktop-route";

const CHANNEL_SETTLE_MS = 350;

const blocked = [
	"[role=dialog]",
	"[role=alertdialog]",
	"[role=menu]",
	"[role=listbox]",
	"[aria-modal=true]",
	"dialog[open]",
	"[data-nested-layer][data-expanded]:not([role=tooltip])",
	"[data-reorder-mode]",
	"[data-message-selection-bar]",
	"[data-suggestions]",
].join(",");

export const installKeyboardNavigation = (
	{ stack, shortcuts, showShortcuts }: DesktopShell,
	navigation: DesktopNavigation,
) => {
	// Preview rows without mounting their feeds or marking them read.
	const [pending, setPending] = createSignal<Destination>();

	let timer: number | undefined;

	const cancel = () => {
		window.clearTimeout(timer);
		setPending(undefined);
	};

	const preview = () => {
		const target = pending();

		return target?.origin === stack.route() ? target : undefined;
	};

	const commit = () => {
		const target = preview();

		batch(() => {
			cancel();

			if (!target || document.querySelector(blocked)) return;

			const { origin, chat } = target;

			if (
				chat.space !== origin.root.space ||
				chat.kind === "thread" ||
				mainConversation(origin)?.kind === "thread" ||
				chat.channel !== origin.chat?.channel
			) {
				navigation.navigate(target);
			}
		});
	};

	const moveSpace = (direction: Direction) => {
		cancel();
		navigation.moveSpace(direction);
	};

	const moveChannel = (direction: Direction, filter: Filter) => {
		const target = navigation.nextChannel(direction, filter, preview()?.chat);

		if (!target) return;

		window.clearTimeout(timer);
		setPending(target);
		timer = window.setTimeout(commit, CHANNEL_SETTLE_MS);

		if (target.chat.space === target.origin.root.space) {
			navigation.followChannel();
		}
	};

	const actions = {
		"shortcuts.open": showShortcuts,
		"quickSwitcher.open": () => {
			cancel();
			navigation.quickSwitcher.show();
		},
		"settings.open": () => openSettings(stack.navigator),
		"channel.previous": () => moveChannel(-1, "all"),
		"channel.next": () => moveChannel(1, "all"),
		"channel.previousUnread": () => moveChannel(-1, "unread"),
		"channel.nextUnread": () => moveChannel(1, "unread"),
		"channel.previousMention": () => moveChannel(-1, "mentions"),
		"channel.nextMention": () => moveChannel(1, "mentions"),
		"space.previous": () => moveSpace(-1),
		"space.next": () => moveSpace(1),
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.defaultPrevented || isCovered(stack.route())) return;

		const target = event.target;

		if (
			target instanceof Element &&
			target.closest("input,textarea,select,[contenteditable=true]")
		) {
			if (!target.closest("[data-composer]")) return;

			if (
				event.key.length === 1 &&
				!event.metaKey &&
				!event.ctrlKey &&
				!event.altKey
			) {
				return;
			}
		}

		if (document.querySelector(blocked)) return;

		// Keep held shortcuts claimed without restarting the rail animation.
		shortcuts.dispatch(event, actions, {
			allowRepeat: !navigation.pendingSpace(),
		});
	};

	const onKeyUp = (event: KeyboardEvent) => {
		if (
			pending() &&
			!event.altKey &&
			!event.ctrlKey &&
			!event.metaKey &&
			!event.shiftKey
		) {
			commit();
		}
	};

	window.addEventListener("keydown", onKeyDown);
	window.addEventListener("keyup", onKeyUp);
	window.addEventListener("pointerdown", cancel, true);
	window.addEventListener("blur", cancel);

	onCleanup(() => {
		cancel();
		window.removeEventListener("keydown", onKeyDown);
		window.removeEventListener("keyup", onKeyUp);
		window.removeEventListener("pointerdown", cancel, true);
		window.removeEventListener("blur", cancel);
	});

	return () => {
		const target = preview();

		return target && target.chat.space === target.origin.root.space
			? target.chat
			: undefined;
	};
};
