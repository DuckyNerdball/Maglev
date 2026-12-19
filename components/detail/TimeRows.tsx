import React from 'react';
import { timeRowsCopy } from '../../constants/copy';
import { fullWhen } from '../../utils/stats/format';
import { InfoRow } from './InfoRow';

/**
 * "Started" (when it was added) and "Finished" (when it first completed), as two plain info rows on a detail screen.
 * Times come from the engine (`addedAt`, `finishedAt`, unix seconds). A time the engine does not
 * know (an item added by an older version, or one not finished yet) hides its row instead of showing a guess.
 * Render it inside `InfoRows`, which spaces the rows.
 */
export function TimeRows({ addedAt, finishedAt }: { addedAt?: number; finishedAt?: number }) {
  const started = fullWhen(addedAt);
  const finished = fullWhen(finishedAt);
  if (!started && !finished) return null;
  return (
    <>
      {started ? <InfoRow label={timeRowsCopy.started} value={started} /> : null}
      {finished ? <InfoRow label={timeRowsCopy.finished} value={finished} /> : null}
    </>
  );
}
