const range = (low, high) => {
  if (low != null && high != null) return low === high ? `${low}` : `${low} to ${high}`;
  return low != null ? `${low} and up` : `up to ${high}`;
};
const has = (low, high) => low != null || high != null;

/** Who can take part, in words. Empty when an event has no rules. */
export const whoCanApply = (e) => [
  has(e.min_age, e.max_age) && `Age ${range(e.min_age, e.max_age)} on the day of the event`,
  has(e.min_grade, e.max_grade) && `Grade ${range(e.min_grade, e.max_grade)}`,
  e.invited_only && 'Invited schools only',
  e.max_per_school && `Up to ${e.max_per_school} from each school`,
].filter(Boolean);

const DAY = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' };
const TIME = { hour: '2-digit', minute: '2-digit' };
export const formatWhen = (start, end) => {
  const s = new Date(start);
  const day = s.toLocaleDateString(undefined, DAY);
  const from = s.toLocaleTimeString(undefined, TIME);
  if (!end) return `${day}, ${from}`;
  const e = new Date(end);
  return e.toDateString() === s.toDateString()
    ? `${day}, ${from} to ${e.toLocaleTimeString(undefined, TIME)}`
    : `${day}, ${from} to ${e.toLocaleDateString(undefined, DAY)}, ${e.toLocaleTimeString(undefined, TIME)}`;
};
export const formatDeadline = (time) => new Date(time).toLocaleString(undefined, { ...DAY, ...TIME });
