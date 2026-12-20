import { expect, it, vi } from "vitest";
import { rankDestinations } from "./quick-switcher-search";

vi.mock(
	"@colibri-social/ui",
	() => import("../../../../ui/src/utils/fold-text"),
);

const rank = (query: string, ...names: string[]) => {
	const targets = names.map((name) => ({ community: { name } }));

	return rankDestinations(targets, query).map(
		(target) => target.community.name,
	);
};

it("keeps exact, prefix and substring matches ahead of abbreviations", () => {
	expect(rank("dev", "design-events", "game-dev", "developer", "Dev")).toEqual([
		"Dev",
		"developer",
		"game-dev",
		"design-events",
	]);
});

it("rewards word starts and consecutive letters, including better runs later in a name", () => {
	expect(rank("abc", "a1b2c", "a-b-c", "a1bc", "ax-ab-c")).toEqual([
		"ax-ab-c",
		"a-b-c",
		"a1bc",
		"a1b2c",
	]);

	expect(rank("dev", "undeveloped", "game-dev")).toEqual([
		"game-dev",
		"undeveloped",
	]);
});

it("folds accents, requires ordered letters and preserves ties in the supplied order", () => {
	expect(rank("clbr", "Colibri", "Cólóbrí", "Corbl", "Colabro")).toEqual([
		"Colibri",
		"Cólóbrí",
		"Colabro",
	]);

	expect(rank("aa", "a", "ab", "alpha")).toEqual(["alpha"]);
});

it("requires every term, supports channel-only search and ranks direct matches first", () => {
	const community = { name: "Night Owls" };
	const space = { community };
	const showcase = { community, channel: { name: "Showcase" } };

	const other = {
		community: { name: "Other" },
		channel: { name: "Night Owls" },
	};

	const destinations = [space, showcase, other];

	expect(rankDestinations(destinations, "#shwc nght")).toEqual([showcase]);
	expect(rankDestinations(destinations, "#night")).toEqual([other, showcase]);
	expect(rankDestinations(destinations, "#")).toEqual([showcase, other]);
	expect(rankDestinations(destinations, "nght xyz")).toEqual([]);
});
