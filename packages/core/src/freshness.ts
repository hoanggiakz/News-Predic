const MS_PER_HOUR = 3_600_000;

/**
 * BR-201: an item older than `maxAgeHours` (72 by default, from config) is not scored. Exactly
 * `maxAgeHours` old still counts as fresh. An item dated after `now` (a publisher's clock running
 * ahead) is fresh too: it is as new as an item can be.
 */
export function isItemFresh(publishedAt: Date, now: Date, maxAgeHours: number): boolean {
  return now.getTime() - publishedAt.getTime() <= maxAgeHours * MS_PER_HOUR;
}
