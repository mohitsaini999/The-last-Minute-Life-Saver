export interface SubTask {
  id: string;
  title: string;
  deadline: string; // ISO or human-readable deadline before the parent deadline
  completed: boolean;
}

export interface TaskAIAnalysis {
  priorityRank: number; // Lower is higher priority (e.g., 1, 2, 3...)
  urgencyScore: number; // 1-100 scale
  reason: string; // One-line explanation of the ranking/priority
  quadrant: 'urgent_important' | 'important_not_urgent' | 'urgent_not_important' | 'neither';
}

export interface Task {
  id: string;
  title: string;
  deadline: string; // datetime-local string format "YYYY-MM-DDTHH:mm"
  estimatedTime: number; // hours (e.g., 2, 0.5)
  notes?: string;
  completed: boolean;
  subTasks?: SubTask[];
  aiAnalysis?: TaskAIAnalysis;
}

export interface TodayFocus {
  topTaskIds: string[]; // Up to 3 task IDs
  reasons: Record<string, string>; // task ID -> reasoning
  dailyQuote: string; // Motivational advice
  timeManagementStrategy: string; // Action plan based on free hours
}

export interface NudgeRequest {
  taskTitle: string;
  timeLeftString: string;
  estimatedTime: number;
}

export interface NudgeResponse {
  nudgeMessage: string;
}
