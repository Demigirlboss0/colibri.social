import {
	createRipple,
	Modal,
	ModalContent,
	SearchField,
	SpaceIcon,
} from "@colibri-social/ui";
import { ChatSquareDotsIcon } from "@solar-icons/solid/bold/chat-square-dots";
import {
	createEffect,
	createMemo,
	createSignal,
	createUniqueId,
	For,
	on,
	Show,
} from "solid-js";
import { spaceNameOf } from "../../data/space-name";
import type { DesktopNavigation } from "./desktop-navigation";
import { rankDestinations } from "./quick-switcher-search";

type Switcher = DesktopNavigation["quickSwitcher"];
type Destination = ReturnType<Switcher["destinations"]>[number];

export const QuickSwitcher = (props: Switcher) => {
	let origin: HTMLElement | undefined;
	let input: HTMLInputElement | undefined;

	const dismiss = () => {
		if (!props.open()) return;

		props.close();

		// Resume typing immediately, even while the switcher fades out.
		if (origin?.isContentEditable) origin.focus({ preventScroll: true });
	};

	return (
		<Modal
			open={props.open()}
			onOpenChange={(open) => {
				if (!open) dismiss();
			}}
			keepKeyboard
		>
			<ModalContent
				motion="fade"
				title="Quick Switcher"
				closeLabel="Close Quick Switcher"
				onOpenAutoFocus={(event) => {
					event.preventDefault();

					origin =
						document.activeElement instanceof HTMLElement
							? document.activeElement
							: undefined;

					input?.focus();
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();

					if (document.activeElement === document.body) {
						origin?.focus({ preventScroll: true });
					}

					origin = undefined;
					input = undefined;
				}}
			>
				<Picker
					{...props}
					dismiss={dismiss}
					bindInput={(element) => {
						input = element;
					}}
				/>
			</ModalContent>
		</Modal>
	);
};

const Picker = (
	props: Switcher & {
		dismiss: () => void;
		bindInput: (input: HTMLInputElement) => void;
	},
) => {
	const id = createUniqueId();
	const [query, setQuery] = createSignal("");
	const [selection, setSelection] = createSignal<string>();

	// Navigation can reorder Spaces while the dialog is still fading out.
	const targets = createMemo<Destination[]>(
		(previous) => (props.open() ? props.destinations() : previous),
		[],
	);

	const results = createMemo(() => rankDestinations(targets(), query()));

	const keyOf = (target: Destination) => {
		return target.channel?.space ?? target.community.did;
	};

	// A pending Space switch can reorder the list after an arrow press.
	const active = createMemo(() => {
		const rows = results();
		const key = selection();

		if (key === undefined) return rows.length ? 0 : -1;

		return rows.findIndex((row) => keyOf(row) === key);
	});

	const revealSelection = () => {
		document
			.getElementById(`${id}-${active()}`)
			?.scrollIntoView({ block: "nearest" });
	};

	createEffect(
		on(results, () => {
			if (selection() !== undefined) revealSelection();
		}),
	);

	let list: HTMLDivElement | undefined;

	const choose = (target: Destination) => {
		if (!props.open()) return;

		props.close();
		props.select(target.community, target.channel);
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (
			!props.open() ||
			event.isComposing ||
			event.ctrlKey ||
			event.altKey ||
			event.metaKey ||
			event.shiftKey
		) {
			return;
		}

		if (event.key === "Escape") {
			event.preventDefault();
			props.dismiss();

			return;
		}

		const rows = results();

		if (event.key === "Enter") {
			event.preventDefault();

			const target = rows[active()];

			if (target && !event.repeat) choose(target);

			return;
		}

		if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

		event.preventDefault();

		if (!rows.length) return;

		const delta = event.key === "ArrowDown" ? 1 : -1;

		const start = active() < 0 && delta < 0 ? 0 : active();

		setSelection(keyOf(rows[(start + delta + rows.length) % rows.length]));
		revealSelection();
	};

	return (
		<div class="flex min-h-0 flex-col gap-3">
			<SearchField
				ref={props.bindInput}
				aria-label="Search Spaces and channels"
				placeholder="Search Spaces and channels"
				value={query()}
				onChange={(value) => {
					if (!props.open()) return;

					setQuery(value);

					if (list) list.scrollTop = 0;

					setSelection(undefined);
				}}
				onKeyDown={onKeyDown}
				aria-controls={id}
				aria-activedescendant={active() < 0 ? undefined : `${id}-${active()}`}
			/>
			<div
				ref={list}
				id={id}
				role="listbox"
				aria-label="Destinations"
				class="-mx-4 h-[min(338px,45dvh)] overflow-y-auto overscroll-contain border-0 border-y border-solid border-border p-2"
			>
				<For
					each={results()}
					fallback={
						<p
							role="status"
							class="my-8 text-center text-sm text-muted-foreground"
						>
							No matching Spaces or channels
						</p>
					}
				>
					{(target, i) => {
						const space = spaceNameOf(target.community);
						const ripple = createRipple();

						return (
							<button
								ref={ripple}
								type="button"
								role="option"
								tabIndex={-1}
								id={`${id}-${i()}`}
								aria-selected={active() === i()}
								onClick={() => choose(target)}
								onPointerMove={(event) => {
									if (
										event.pointerType === "mouse" &&
										(event.movementX || event.movementY)
									) {
										setSelection(keyOf(target));
									}
								}}
								class="ripple flex h-10 w-full cursor-pointer items-center gap-2 rounded-control-sm px-2 text-left text-base leading-5 font-medium text-foreground outline-none select-none focus-ring-inset aria-selected:bg-popover-highlight"
							>
								<Show
									when={target.channel}
									fallback={
										<SpaceIcon
											size={20}
											name={space}
											src={target.community.picture}
										/>
									}
								>
									<ChatSquareDotsIcon
										size={20}
										class="mx-0.5 size-4 shrink-0 text-muted-foreground"
										aria-hidden="true"
									/>
								</Show>
								<span class="truncate">{target.channel?.name ?? space}</span>
								<span class="ml-auto max-w-[45%] truncate text-xs font-medium text-muted-foreground">
									{target.channel ? space : "Space"}
								</span>
							</button>
						);
					}}
				</For>
			</div>
			<div class="flex items-center gap-4 text-xs font-medium text-muted-foreground [&_kbd]:rounded-control-xs [&_kbd]:border [&_kbd]:border-border [&_kbd]:bg-secondary [&_kbd]:px-1 [&_kbd]:py-0.5 [&_kbd]:font-sans [&_kbd]:text-foreground">
				<span>
					<kbd>↑</kbd> <kbd>↓</kbd> Navigate
				</span>
				<span>
					<kbd>Enter</kbd> Open
				</span>
				<span>
					<kbd>Esc</kbd> Close
				</span>
			</div>
		</div>
	);
};
