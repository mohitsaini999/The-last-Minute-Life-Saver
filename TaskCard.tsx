/**
 * Date and time helpers for "The Last-Minute Life Saver"
 */

export function formatDateTime(dateTimeStr: string): string {
  if (!dateTimeStr) return "";
  const d = new Date(dateTimeStr);
  return d.toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export interface TimeLeft {
  text: string;
  isUrgent: boolean; // < 2 hours
  isOverdue: boolean;
  hoursLeft: number;
}

export function getTimeLeft(dateTimeStr: string): TimeLeft {
  if (!dateTimeStr) {
    return { text: "No deadline", isUrgent: false, isOverdue: false, hoursLeft: Infinity };
  }

  const now = new Date();
  const deadline = new Date(dateTimeStr);
  const diffMs = deadline.getTime() - now.getTime();
  const diffHrs = diffMs / (1000 * 60 * 60);

  if (diffHrs < 0) {
    const absHrs = Math.abs(diffHrs);
    let text = "Overdue! ";
    if (absHrs < 1) {
      text += `${Math.round(absHrs * 60)}m ago`;
    } else if (absHrs < 24) {
      text += `${Math.floor(absHrs)}h ago`;
    } else {
      text += `${Math.floor(absHrs / 24)}d ago`;
    }
    return { text, isUrgent: true, isOverdue: true, hoursLeft: diffHrs };
  }

  if (diffHrs < 1) {
    const mins = Math.round(diffHrs * 60);
    return { text: `${mins}m left`, isUrgent: true, isOverdue: false, hoursLeft: diffHrs };
  }

  if (diffHrs < 24) {
    const hrs = Math.floor(diffHrs);
    const mins = Math.round((diffHrs - hrs) * 60);
    return { 
      text: `${hrs}h ${mins}m left`, 
      isUrgent: diffHrs <= 2, 
      isOverdue: false, 
      hoursLeft: diffHrs 
    };
  }

  const days = Math.floor(diffHrs / 24);
  const remainingHrs = Math.floor(diffHrs % 24);
  return { 
    text: `${days}d ${remainingHrs}h left`, 
    isUrgent: false, 
    isOverdue: false, 
    hoursLeft: diffHrs 
  };
}
