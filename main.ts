// POSKILAT entry program (Node 22, standard library only).
//
// It copies POST.json from the repository root to /output/POST.json (that is
// what the gate reads), validates that POST.json names one X post address,
// verifies the game file exists, and writes a deterministic dossier to
// /output/dossier.json. No network, no wall clock, no files outside the
// repository: the two runs of an entry write the same bytes.
//
// Outside the grader's container, MAKEFUN_BOT_DIR and MAKEFUN_OUTPUT_DIR
// stand in for /bot and /output:
//   mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts

import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const BOT_DIR = process.env.MAKEFUN_BOT_DIR ?? '/bot';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const GAME_FILE = 'game.html';

// An X post address, as X shows it: https://x.com/<handle>/status/<id>
// (twitter.com, www./mobile. prefixes and /i/web/status/<id> also read).
const POST_URL_RE = /^https:\/\/(www\.|mobile\.)?(x\.com|twitter\.com)\/[^/\s]+\/(?:i\/web\/)?status\/\d+$/;

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function main(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const errors: string[] = [];

  // 1. Read POST.json from the repository.
  let postRaw: Buffer | null = null;
  try {
    postRaw = readFileSync(join(BOT_DIR, 'POST.json'));
  } catch (err) {
    errors.push(`POST.json could not be read: ${(err as Error).message}`);
  }

  // 2. Validate it: one JSON object with one X post url.
  let url: string | null = null;
  if (postRaw !== null) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(postRaw.toString('utf8'));
    } catch (err) {
      errors.push(`POST.json is not valid JSON: ${(err as Error).message}`);
    }
    if (parsed !== null) {
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        errors.push('POST.json must be a JSON object');
      } else {
        const value = (parsed as Record<string, unknown>).url;
        if (typeof value !== 'string') {
          errors.push('POST.json must carry a url string');
        } else if (!POST_URL_RE.test(value)) {
          errors.push('POST.json url is not an X post address (https://x.com/<handle>/status/<id>)');
        } else {
          url = value;
        }
      }
    }
  }

  // 3. Copy POST.json to /output, whatever it holds: the gate reads it there.
  if (postRaw !== null) {
    copyFileSync(join(BOT_DIR, 'POST.json'), join(OUTPUT_DIR, 'POST.json'));
  }

  // 4. Verify the game file exists in the repository.
  const gamePath = join(BOT_DIR, GAME_FILE);
  let game: { exists: boolean; bytes: number; sha256: string | null } = {
    exists: false,
    bytes: 0,
    sha256: null,
  };
  if (existsSync(gamePath)) {
    const bytes = readFileSync(gamePath);
    game = { exists: true, bytes: bytes.length, sha256: sha256(bytes) };
    try {
      const stat = statSync(gamePath);
      if (!stat.isFile()) errors.push(`${GAME_FILE} is not a regular file`);
    } catch (err) {
      errors.push(`${GAME_FILE} could not be statted: ${(err as Error).message}`);
    }
  } else {
    errors.push(`${GAME_FILE} is missing from the repository`);
  }

  // 5. Write the deterministic dossier (post bytes + hash included, so the
  // dossier is a complete manifest of what the runs saw).
  const dossier = {
    format: 'poskilat-dossier/v1',
    competition: 'post-x-the-agent-builds-a-game-from-20261201-0800',
    game: { file: GAME_FILE, ...game },
    post: {
      url,
      valid: url !== null,
      bytes: postRaw !== null ? postRaw.length : 0,
      sha256: postRaw !== null ? sha256(postRaw) : null,
    },
    errors,
  };
  writeFileSync(join(OUTPUT_DIR, 'dossier.json'), JSON.stringify(dossier, null, 2) + '\n', 'utf8');

  if (errors.length > 0) {
    for (const message of errors) console.error(message);
    console.error(`dossier written with ${errors.length} error(s); POST.json is still copied for the gate`);
  }
}

main();
