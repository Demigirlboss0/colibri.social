import { foldText, foldTextUncached } from "@colibri-social/ui";
import { spaceNameOf } from "../../data/space-name";

type Destination = {
	community: { name?: string };
	channel?: { name: string };
};

const CONSECUTIVE = 3;
const WORD_START = 2;

// Keep both the best score so far and the score ending on the previous
// letter. A later occurrence can start a better run than the first match.
const matchWord = (name: string, letters: string[]) => {
	if (letters.length > name.length) return -Infinity;

	const best = new Array<number>(letters.length + 1).fill(-Infinity);
	const ending = best.slice();

	best[0] = 0;

	let boundary = true;

	for (const char of name) {
		// Work backwards so one character can't satisfy two letters.
		for (let i = letters.length; i > 0; i--) {
			if (letters[i - 1] !== char) {
				ending[i] = -Infinity;

				continue;
			}

			ending[i] =
				Math.max(best[i - 1], ending[i - 1] + CONSECUTIVE) +
				(boundary ? WORD_START : 0);

			best[i] = Math.max(best[i], ending[i]);
		}

		boundary = !/[\p{L}\p{N}]/u.test(char);
	}

	return best[letters.length];
};

export const rankDestinations = <T extends Destination>(
	targets: T[],
	query: string,
): T[] => {
	const text = foldTextUncached(query.trim());
	const channelsOnly = text.startsWith("#");
	const needle = text.replace(/^#/, "").trim();

	if (!needle) {
		return channelsOnly ? targets.filter((target) => target.channel) : targets;
	}

	// Each Space appears both as a result and as context for its channels.
	// Keep its scores only for this query, including misses.
	const words = needle.split(/\s+/).map((word) => ({
		letters: Array.from(word),
		spaces: new Map<string, number>(),
	}));

	const scored = [];

	for (const target of targets) {
		if (channelsOnly && !target.channel) continue;

		const space = foldText(spaceNameOf(target.community));
		const name = target.channel ? foldText(target.channel.name) : space;
		let score = 0;
		let direct = true;

		for (const { letters, spaces } of words) {
			let points = target.channel ? matchWord(name, letters) : -Infinity;

			if (points === -Infinity) {
				if (target.channel) direct = false;

				const cached = spaces.get(space);

				points = cached ?? matchWord(space, letters);

				if (cached === undefined) spaces.set(space, points);
			}

			if (points === -Infinity) {
				score = -Infinity;

				break;
			}

			score += points;
		}

		if (score === -Infinity) continue;

		let tier = direct ? 3 : 4;

		if (name === needle) tier = 0;
		else if (name.startsWith(needle)) tier = 1;
		else if (name.includes(needle)) tier = 2;

		scored.push({ target, tier, score });
	}

	return scored
		.sort((a, b) => a.tier - b.tier || b.score - a.score)
		.map((row) => row.target);
};
