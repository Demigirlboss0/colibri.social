import { createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { DEVICE_KEYS } from "../../data/device-prefs";
import {
	DEV_PATH,
	HQ,
	mainEditor,
	mount,
	until,
} from "../../screens/channel/desktop-test-kit";

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.removeItem(DEVICE_KEYS.shortcutOverrides);
});

const mac = /Mac|iPhone|iPad/.test(
	window.navigator.platform || window.navigator.userAgent,
);

const shortcut = mac ? "{Meta>}k{/Meta}" : "{Control>}k{/Control}";

const search = () => {
	return document.querySelector<HTMLInputElement>(
		'input[aria-label="Search Spaces and channels"]',
	);
};

const selected = () => {
	return document.querySelector<HTMLElement>(
		"[role=option][aria-selected=true]",
	);
};

const open = async (keys = shortcut) => {
	await userEvent.keyboard(keys);
	await until(() => document.activeElement === search());
};

it("preserves drafts, restores message focus on Escape and reopens with a fresh query", async () => {
	await mount();
	await userEvent.click(mainEditor());
	await userEvent.keyboard("Keep me{Escape}");
	await until(() => !!document.activeElement?.matches("[data-message]"));

	const message = document.activeElement;

	await open();
	await userEvent.keyboard("zzz-no-hit{Enter}");
	expect(selected()).toBeNull();

	const input = search();

	expect(input).toBe(document.activeElement);
	await userEvent.keyboard("{Escape}");
	// Clearing too early flashes the unfiltered list during the exit animation.
	expect(input?.value).toBe("zzz-no-hit");
	await until(() => !search() && document.activeElement === message);
	expect(mainEditor().textContent).toBe("Keep me");
	await open();
	expect(search()?.value).toBe("");
	expect(selected()?.textContent).toContain("Colibri HQ");
});

it("returns typing to the draft immediately when dismissed mid-animation", async () => {
	await mount();
	await userEvent.click(mainEditor());
	await open();
	await userEvent.keyboard("design{Escape}abc");
	await until(() => !search());
	expect(mainEditor().textContent).toBe("abc");
});

it("cancels a pending channel preview when the switcher opens", async () => {
	await mount();

	window.dispatchEvent(
		new KeyboardEvent("keydown", {
			key: "ArrowUp",
			altKey: true,
			cancelable: true,
		}),
	);

	const selectedChannel = () => {
		return document.querySelector("[data-channel-row][data-active]")
			?.textContent;
	};

	expect(selectedChannel()).toContain("design");
	await open();
	expect(selectedChannel()).toContain("dev");
	await userEvent.keyboard("{Escape}");
	await until(() => !search());
	expect(location.pathname).toBe(DEV_PATH);
});

it("keeps search focus when a pending Space finishes opening", async () => {
	await mount();
	await userEvent.keyboard("{Control>}{Alt>}{ArrowDown}{/Alt}{/Control}");
	await open();
	await until(() => !location.pathname.includes(HQ) && !!mainEditor());
	await userEvent.keyboard("design");
	expect(document.activeElement).toBe(search());
	expect(search()?.value).toBe("design");
	expect(mainEditor().textContent).toBe("");
});

it("excludes voice and unreadable text channels from search", async () => {
	const { store } = await mount();
	const community = store.spaceByKey(HQ);

	if (!community) throw new Error("Missing Space");

	const space = store.space(community);
	const channels = space.channels.value() ?? [];
	const source = channels.find((channel) => channel.name === "design");

	if (!source) throw new Error("Missing text channel");

	const hidden = {
		...source,
		category: undefined,
		name: "secret",
		viewer: { ...source.viewer, canRead: false },
	};

	vi.spyOn(space.channels, "value").mockReturnValue([...channels, hidden]);
	await open();

	const list = document.querySelector("[role=listbox]");

	expect(list?.textContent).toContain("design");
	expect(list?.textContent).not.toMatch(/lounge|secret/);
});

it("wraps arrow selection and opens a readable channel across Spaces", async () => {
	await mount();
	await userEvent.click(mainEditor());
	await open();

	const rows = document.querySelectorAll("[role=option]");

	await userEvent.keyboard("{ArrowUp}");
	expect(selected()).toBe(rows[rows.length - 1]);
	expect(search()?.getAttribute("aria-activedescendant")).toBe(selected()?.id);
	await userEvent.keyboard("{ArrowDown}");
	expect(selected()).toBe(rows[0]);
	await userEvent.keyboard("#nght shwc");
	await until(() => !!selected()?.textContent?.includes("showcase"));
	await userEvent.keyboard("{Enter}");
	await until(() => location.pathname.endsWith("/showcase") && !search());
	await until(() => !!mainEditor() && document.activeElement === mainEditor());
});

it("honors a remapped shortcut and opens a Space by name with a click", async () => {
	localStorage.setItem(
		DEVICE_KEYS.shortcutOverrides,
		JSON.stringify({ "quickSwitcher.open": [{ key: "F2" }] }),
	);

	const { store } = await mount();

	await userEvent.keyboard(shortcut);
	expect(search()).toBeNull();
	await open("{F2}");
	await userEvent.keyboard("trailheads");

	const target = store.communities
		.value()
		?.find((space) => space.name === "Trailheads");

	if (!target) throw new Error("Missing Trailheads");

	const row = selected();

	if (!row) throw new Error("Missing Space result");

	expect(row.textContent).toBe("TrailheadsSpace");
	await userEvent.click(row);
	await until(() => location.pathname.includes(target.did) && !search());
});

it("opens the selected channel in this Space without sending the draft", async () => {
	await mount();
	await userEvent.click(mainEditor());
	await userEvent.keyboard("Draft");
	await open();
	await userEvent.keyboard("dsgn{Enter}");
	await until(() => location.pathname.endsWith("/design") && !search());
	await until(() => !!mainEditor() && document.activeElement === mainEditor());
	await open();
	await userEvent.keyboard("#dev{Enter}");

	await until(
		() =>
			location.pathname === DEV_PATH && mainEditor()?.textContent === "Draft",
	);
});

it("keeps the chosen channel when Spaces reorder during search", async () => {
	const { store } = await mount();
	const [spaces, setSpaces] = createSignal(store.communities.value() ?? []);

	vi.spyOn(store.communities, "value").mockImplementation(spaces);
	await open();
	await userEvent.keyboard("#{ArrowUp}");

	const chosen = selected()?.textContent;

	expect(chosen).toContain("archive");
	setSpaces((items) => [...items].reverse());
	expect(selected()?.textContent).toBe(chosen);
	await userEvent.keyboard("{Enter}");
	await until(() => location.pathname.endsWith("/archive") && !search());
});
