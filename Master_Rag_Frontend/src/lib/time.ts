import { formatDistanceToNow, isValid, parseISO } from "date-fns";

export const formatTimestamp = (timestamp: string): string => {
  try {
    const date = parseISO(timestamp);
    if (!isValid(date)) return timestamp;
    return formatDistanceToNow(date, { addSuffix: true });
  } catch {
    return timestamp;
  }
};
