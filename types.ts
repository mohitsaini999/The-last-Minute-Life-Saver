import React from "react";
import { Task, SubTask, TodayFocus } from "./types";
import { TodayFocusCard } from "./components/TodayFocusCard";
import { TaskCard } from "./components/TaskCard";
import { TaskForm } from "./components/TaskForm";
import { getTimeLeft } from "./utils/dateUtils";
import { 
  Sparkles, 
  Plus, 
  AlertTriangle, 
  Activity, 
  HelpCircle,
  TrendingUp,
  Brain,
  CheckCircle,
  Bell,
  RefreshCw,
  Info,
  Calendar,
  Layers,
  Search,
  CheckSquare,
  Clock,
  Clock3
} from "lucide-react";

const STORAGE_KEY = "last_minute_lifesaver_tasks_v1";
const FOCUS_STORAGE_KEY = "last_minute_lifesaver_focus_v1";
const NUDGE_STORAGE_KEY = "last_minute_lifesaver_nudges_v1";
const FREE_HOURS_STORAGE_KEY = "last_minute_lifesaver_free_hours_v1";

export default function App() {
  // State
  const [tasks, setTasks] = React.useState<Task[]>([]);
  const [focus, setFocus] = React.useState<TodayFocus | null>(null);
  const [freeHours, setFreeHours] = React.useState<number>(4);
  const [isFormOpen, setIsFormOpen] = React.useState(false);
  const [taskToEdit, setTaskToEdit] = React.useState<Task | null>(null);
  
  // Search & Filters
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<"all" | "active" | "completed">("all");
  const [quadrantFilter, setQuadrantFilter] = React.useState<"all" | "urgent_important" | "important_not_urgent" | "urgent_not_important" | "neither">("all");

  // Loadings
  const [globalLoading, setGlobalLoading] = React.useState(false);
  const [focusLoading, setFocusLoading] = React.useState(false);
  const [breakdownLoadingMap, setBreakdownLoadingMap] = React.useState<Record<string, boolean>>({});
  
  // Nudges
  const [activeNudges, setActiveNudges] = React.useState<Record<string, string>>({});
  const [nudgeLoadingMap, setNudgeLoadingMap] = React.useState<Record<string, boolean>>({});

  // 1. Initial State Loading
  React.useEffect(() => {
    try {
      const storedTasks = localStorage.getItem(STORAGE_KEY);
      if (storedTasks) {
        setTasks(JSON.parse(storedTasks));
      } else {
        // Seed some mock/initial realistic tasks for demonstration
        const tomorrow = new Date();
        tomorrow.setHours(tomorrow.getHours() + 1.5); // Urgent task due in 1.5h
        const pad = (num: number) => String(num).padStart(2, "0");
        const t1Str = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}T${pad(tomorrow.getHours())}:${pad(tomorrow.getMinutes())}`;

        const dayAfter = new Date();
        dayAfter.setDate(dayAfter.getDate() + 2);
        const t2Str = `${dayAfter.getFullYear()}-${pad(dayAfter.getMonth() + 1)}-${pad(dayAfter.getDate())}T14:00`;

        const seedTasks: Task[] = [
          {
            id: "seed-1",
            title: "Submit Final Draft for Marketing Strategy Plan",
            deadline: t1Str,
            estimatedTime: 2.5,
            notes: "Must upload the finished PDF version to the shared workspace. Check the requirements checklist.",
            completed: false,
            aiAnalysis: {
              priorityRank: 1,
              urgencyScore: 95,
              reason: "Due in less than 2 hours. High effort remaining. This is a critical submission.",
              quadrant: "urgent_important"
            }
          },
          {
            id: "seed-2",
            title: "Prep Slide Presentation for the Board Meeting",
            deadline: t2Str,
            estimatedTime: 4,
            notes: "Draft initial flow of slides. Focus on visual metrics and Q2 earnings targets.",
            completed: false,
            aiAnalysis: {
              priorityRank: 2,
              urgencyScore: 65,
              reason: "Sufficient buffer time, but large effort estimation. Start outlining chunks early.",
              quadrant: "important_not_urgent"
            }
          }
        ];
        setTasks(seedTasks);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(seedTasks));
      }

      const storedFocus = localStorage.getItem(FOCUS_STORAGE_KEY);
      if (storedFocus) {
        setFocus(JSON.parse(storedFocus));
      }

      const storedNudges = localStorage.getItem(NUDGE_STORAGE_KEY);
      if (storedNudges) {
        setActiveNudges(JSON.parse(storedNudges));
      }

      const storedHours = localStorage.getItem(FREE_HOURS_STORAGE_KEY);
      if (storedHours) {
        setFreeHours(Number(storedHours));
      }
    } catch (e) {
      console.error("Error reading localStorage:", e);
    }
  }, []);

  // 2. State Syncing to localStorage
  const saveTasks = (newTasks: Task[]) => {
    setTasks(newTasks);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newTasks));
  };

  const saveFocus = (newFocus: TodayFocus | null) => {
    setFocus(newFocus);
    if (newFocus) {
      localStorage.setItem(FOCUS_STORAGE_KEY, JSON.stringify(newFocus));
    } else {
      localStorage.removeItem(FOCUS_STORAGE_KEY);
    }
  };

  const saveHours = (hours: number) => {
    setFreeHours(hours);
    localStorage.setItem(FREE_HOURS_STORAGE_KEY, String(hours));
  };

  // 3. AI Service Actions
  const runAIPrioritization = async (tasksToAnalyze: Task[]) => {
    if (tasksToAnalyze.length === 0) return;
    setGlobalLoading(true);

    try {
      const response = await fetch("/api/prioritize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tasks: tasksToAnalyze })
      });

      const data = await response.json();
      if (data.success && data.prioritizations) {
        const priorityMap = new Map<string, any>();
        data.prioritizations.forEach((item: any) => {
          priorityMap.set(item.id, item);
        });

        const updatedTasks = tasksToAnalyze.map(task => {
          const aiAnalysis = priorityMap.get(task.id);
          if (aiAnalysis) {
            return {
              ...task,
              aiAnalysis: {
                priorityRank: aiAnalysis.priorityRank,
                urgencyScore: aiAnalysis.urgencyScore,
                reason: aiAnalysis.reason,
                quadrant: aiAnalysis.quadrant
              }
            };
          }
          return task;
        });

        // Re-sort elements by priority rank
        updatedTasks.sort((a, b) => {
          const rankA = a.aiAnalysis?.priorityRank || 999;
          const rankB = b.aiAnalysis?.priorityRank || 999;
          return rankA - rankB;
        });

        saveTasks(updatedTasks);
        // Automatically refresh Today's Focus with the new prioritized list
        await runAIFocus(updatedTasks, freeHours);
      }
    } catch (e) {
      console.error("Prioritization error:", e);
    } finally {
      setGlobalLoading(false);
    }
  };

  const runAIFocus = async (currentTasks: Task[], hoursBudget: number) => {
    const activeTasks = currentTasks.filter(t => !t.completed);
    if (activeTasks.length === 0) {
      saveFocus({
        topTaskIds: [],
        reasons: {},
        dailyQuote: "No tasks to work on! Put your feet up, or launch a new directive below.",
        timeManagementStrategy: "No strategies required. All targets achieved."
      });
      return;
    }

    setFocusLoading(true);
    try {
      const response = await fetch("/api/focus", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tasks: currentTasks,
          freeHours: hoursBudget,
          currentTime: new Date().toISOString()
        })
      });

      const data = await response.json();
      if (data.success && data.focus) {
        saveFocus(data.focus);
      }
    } catch (e) {
      console.error("Focus plan computation error:", e);
    } finally {
      setFocusLoading(false);
    }
  };

  const runAIBreakdown = async (taskId: string) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;

    setBreakdownLoadingMap(prev => ({ ...prev, [taskId]: true }));
    try {
      const response = await fetch("/api/breakdown", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task })
      });

      const data = await response.json();
      if (data.success && data.subTasks) {
        const updatedTasks = tasks.map(t => {
          if (t.id === taskId) {
            return { ...t, subTasks: data.subTasks };
          }
          return t;
        });
        saveTasks(updatedTasks);
      }
    } catch (e) {
      console.error("Breakdown generation error:", e);
    } finally {
      setBreakdownLoadingMap(prev => ({ ...prev, [taskId]: false }));
    }
  };

  // Fetch contextual nudge for highly urgent, incomplete tasks (deadline < 2 hours)
  const triggerNudge = async (task: Task, timeLeftStr: string) => {
    if (nudgeLoadingMap[task.id] || activeNudges[task.id]) return;

    setNudgeLoadingMap(prev => ({ ...prev, [task.id]: true }));
    try {
      const response = await fetch("/api/nudge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskTitle: task.title,
          timeLeftString: timeLeftStr,
          estimatedTime: task.estimatedTime
        })
      });

      const data = await response.json();
      if (data.success && data.nudgeMessage) {
        const newNudges = { ...activeNudges, [task.id]: data.nudgeMessage };
        setActiveNudges(newNudges);
        localStorage.setItem(NUDGE_STORAGE_KEY, JSON.stringify(newNudges));
      }
    } catch (e) {
      console.error("Error fetching nudge:", e);
    } finally {
      setNudgeLoadingMap(prev => ({ ...prev, [task.id]: false }));
    }
  };

  // Periodically check for urgent tasks and trigger nudges
  React.useEffect(() => {
    const checkNudges = () => {
      // Find the single most urgent task that needs a nudge and isn't already being loaded/shown
      const candidate = [...tasks]
        .filter(task => {
          if (task.completed || activeNudges[task.id] || nudgeLoadingMap[task.id]) return false;
          const timing = getTimeLeft(task.deadline);
          return timing.hoursLeft > 0 && timing.hoursLeft <= 2;
        })
        .sort((a, b) => {
          const aTime = new Date(a.deadline).getTime();
          const bTime = new Date(b.deadline).getTime();
          return aTime - bTime;
        })[0];

      if (candidate) {
        const timing = getTimeLeft(candidate.deadline);
        triggerNudge(candidate, timing.text);
      }
    };

    // Run once on load/change with a small delay to let main prioritization settle
    const initialTimeout = setTimeout(checkNudges, 2000);

    const checkInterval = setInterval(checkNudges, 45000); // Check every 45 seconds (friendly on API quota)

    return () => {
      clearTimeout(initialTimeout);
      clearInterval(checkInterval);
    };
  }, [tasks, activeNudges, nudgeLoadingMap]);

  // 4. CRUD handlers
  const handleAddOrEdit = async (formData: { title: string; deadline: string; estimatedTime: number; notes: string }) => {
    let updatedTasks: Task[] = [];

    if (taskToEdit) {
      // Edit
      updatedTasks = tasks.map(t => {
        if (t.id === taskToEdit.id) {
          return {
            ...t,
            title: formData.title,
            deadline: formData.deadline,
            estimatedTime: formData.estimatedTime,
            notes: formData.notes,
            // Keep existing subtasks & completion, but we will prompt AI to re-analyze priority
          };
        }
        return t;
      });
    } else {
      // Add
      const newTask: Task = {
        id: `task-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
        title: formData.title,
        deadline: formData.deadline,
        estimatedTime: formData.estimatedTime,
        notes: formData.notes,
        completed: false
      };
      updatedTasks = [newTask, ...tasks];
    }

    saveTasks(updatedTasks);
    setIsFormOpen(false);
    setTaskToEdit(null);

    // Call prioritization
    await runAIPrioritization(updatedTasks);
  };

  const handleDelete = async (id: string) => {
    const filtered = tasks.filter(t => t.id !== id);
    saveTasks(filtered);

    // Remove any cached nudges
    if (activeNudges[id]) {
      const copy = { ...activeNudges };
      delete copy[id];
      setActiveNudges(copy);
      localStorage.setItem(NUDGE_STORAGE_KEY, JSON.stringify(copy));
    }

    // Call prioritization on leftover
    await runAIPrioritization(filtered);
  };

  const handleToggleComplete = async (id: string) => {
    const updated = tasks.map(t => {
      if (t.id === id) {
        const nextCompleted = !t.completed;
        // If completing, also complete all subtasks
        const updatedSubtasks = t.subTasks?.map(st => ({ ...st, completed: nextCompleted }));
        return { 
          ...t, 
          completed: nextCompleted, 
          subTasks: updatedSubtasks 
        };
      }
      return t;
    });

    saveTasks(updated);

    // Remove any active urgent nudge on completion
    if (activeNudges[id]) {
      const copy = { ...activeNudges };
      delete copy[id];
      setActiveNudges(copy);
      localStorage.setItem(NUDGE_STORAGE_KEY, JSON.stringify(copy));
    }

    // Recalculate focus
    await runAIFocus(updated, freeHours);
  };

  const handleToggleSubtask = async (taskId: string, subtaskId: string) => {
    const updated = tasks.map(t => {
      if (t.id === taskId) {
        const subTasks = t.subTasks?.map(st => {
          if (st.id === subtaskId) {
            return { ...st, completed: !st.completed };
          }
          return st;
        });

        // Check if all subtasks are now complete, if so trigger completed on parent
        const allDone = subTasks ? subTasks.every(st => st.completed) : false;
        return {
          ...t,
          subTasks,
          completed: allDone ? true : t.completed
        };
      }
      return t;
    });

    saveTasks(updated);
    await runAIFocus(updated, freeHours);
  };

  const handleDismissNudge = (id: string) => {
    const copy = { ...activeNudges };
    delete copy[id];
    setActiveNudges(copy);
    localStorage.setItem(NUDGE_STORAGE_KEY, JSON.stringify(copy));
  };

  // Filter and sort computation
  const filteredTasks = React.useMemo(() => {
    return tasks
      .filter(t => {
        const matchesQuery = t.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                             (t.notes && t.notes.toLowerCase().includes(searchQuery.toLowerCase()));
        
        const matchesStatus = statusFilter === "all" ? true :
                              statusFilter === "completed" ? t.completed : !t.completed;

        const matchesQuadrant = quadrantFilter === "all" ? true :
                                t.aiAnalysis?.quadrant === quadrantFilter;

        return matchesQuery && matchesStatus && matchesQuadrant;
      })
      .sort((a, b) => {
        // Active/Incomplete on top, then sorted by AI rank or deadline proximity
        if (a.completed && !b.completed) return 1;
        if (!a.completed && b.completed) return -1;

        const rankA = a.aiAnalysis?.priorityRank || 999;
        const rankB = b.aiAnalysis?.priorityRank || 999;
        
        if (rankA !== rankB) return rankA - rankB;

        // Fallback to deadline timestamp
        return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
      });
  }, [tasks, searchQuery, statusFilter, quadrantFilter]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 selection:bg-indigo-500 selection:text-white">
      {/* Dynamic Header */}
      <header className="bg-slate-900 text-white py-6 px-4 md:px-8 shadow-md border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-gradient-to-tr from-indigo-500 to-rose-500 rounded-2xl shadow-xl shadow-indigo-500/20">
              <Brain className="w-6 h-6 text-white animate-pulse" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-black tracking-tight bg-gradient-to-r from-white via-slate-200 to-indigo-300 bg-clip-text text-transparent">
                THE LAST-MINUTE LIFE SAVER
              </h1>
              <p className="text-xs text-slate-400 font-medium tracking-wide">
                Active Proactive Procrastination Eradication Matrix
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => runAIPrioritization(tasks)}
              disabled={globalLoading || tasks.length === 0}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-750 text-slate-200 text-xs font-mono font-bold rounded-xl border border-slate-700/50 flex items-center gap-2 transition-all disabled:opacity-40"
              title="Force AI Prioritization Refresh"
              id="global-ai-refresh-btn"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${globalLoading ? "animate-spin text-indigo-400" : ""}`} />
              <span>AI Priority Re-Rank</span>
            </button>

            <button
              onClick={() => {
                setTaskToEdit(null);
                setIsFormOpen(true);
              }}
              className="px-4 py-2 bg-gradient-to-r from-amber-500 to-red-500 hover:from-amber-600 hover:to-red-600 text-slate-950 text-xs font-mono font-black rounded-xl shadow-md shadow-amber-500/10 flex items-center gap-1.5 transition-all"
              id="main-add-task-btn"
            >
              <Plus className="w-4 h-4 text-slate-950 stroke-[3px]" />
              <span>LOG DIRECTIVE</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 md:px-8 py-6 space-y-6">
        
        {/* Urgent Nudge Banner/Toast System */}
        {Object.keys(activeNudges).length > 0 && (
          <div className="space-y-3">
            {Object.entries(activeNudges).map(([taskId, nudgeText]) => {
              const task = tasks.find(t => t.id === taskId);
              if (!task) return null;
              return (
                <div 
                  key={taskId}
                  className="bg-red-500 text-white rounded-2xl p-4 md:p-5 flex items-start justify-between gap-4 border border-red-400 shadow-xl shadow-red-500/10 transition-all duration-300 relative overflow-hidden animate-bounce-subtle"
                  id={`nudge-banner-${taskId}`}
                >
                  <div className="absolute top-0 right-0 p-8 bg-white/5 rounded-full blur-2xl pointer-events-none" />
                  <div className="flex items-start gap-3.5 relative z-10">
                    <div className="p-2.5 bg-white/20 rounded-xl">
                      <Bell className="w-5 h-5 text-white animate-swing" />
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-mono font-black tracking-wider bg-black/20 px-2 py-0.5 rounded-full">
                        Critical Threat Warning
                      </span>
                      <h4 className="text-base font-extrabold mt-1 leading-snug">
                        {nudgeText}
                      </h4>
                      <p className="text-xs text-white/80 mt-1 font-sans">
                        Task: <strong className="underline">{task.title}</strong> — Needs {task.estimatedTime}h to finish.
                      </p>
                    </div>
                  </div>
                  <button 
                    onClick={() => handleDismissNudge(taskId)}
                    className="p-1 text-white/65 hover:text-white hover:bg-white/10 rounded-lg transition-colors font-semibold self-center"
                    id={`dismiss-nudge-${taskId}`}
                  >
                    Dismiss
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Global Loading overlay */}
        {globalLoading && (
          <div className="bg-indigo-50 border border-indigo-200 text-indigo-700 rounded-2xl p-4 flex items-center gap-3 animate-pulse">
            <RefreshCw className="w-5 h-5 animate-spin" />
            <div className="text-xs font-mono">
              <span className="font-bold block">Recalculating Priority Coordinates...</span>
              <span>Gemini is modeling deadlines, effort estimations, and Eisenhower urgency factors.</span>
            </div>
          </div>
        )}

        {/* 1. Today's Focus Section */}
        <TodayFocusCard
          focus={focus}
          tasks={tasks}
          freeHours={freeHours}
          setFreeHours={saveHours}
          onRefreshFocus={() => runAIFocus(tasks, freeHours)}
          loading={focusLoading}
          onToggleTask={handleToggleComplete}
        />

        {/* Modal / Inline form overlay */}
        {isFormOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-lg animate-scale-up">
              <TaskForm
                taskToEdit={taskToEdit}
                onSubmit={handleAddOrEdit}
                onCancel={() => {
                  setIsFormOpen(false);
                  setTaskToEdit(null);
                }}
              />
            </div>
          </div>
        )}

        {/* Filters & Directives Section */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-black tracking-tight text-slate-800 flex items-center gap-1.5">
                <Layers className="w-5 h-5 text-indigo-500" />
                Active Mission Directives
              </h2>
              <p className="text-xs text-slate-400">Total count: {tasks.length} ({tasks.filter(t => !t.completed).length} incomplete)</p>
            </div>

            {/* Filter controls */}
            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              {/* Search Bar */}
              <div className="relative flex-1 md:flex-initial">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search directives..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full md:w-48 bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-4 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-sans"
                />
              </div>

              {/* Status Select */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all font-sans cursor-pointer"
              >
                <option value="all">All Directives</option>
                <option value="active">Active/Incomplete</option>
                <option value="completed">Completed</option>
              </select>

              {/* Quadrant Select */}
              <select
                value={quadrantFilter}
                onChange={(e) => setQuadrantFilter(e.target.value as any)}
                className="bg-slate-50 border border-slate-200 text-slate-700 text-xs rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all font-sans cursor-pointer"
              >
                <option value="all">All Eisenhower Sectors</option>
                <option value="urgent_important">Urgent & Important (Do First)</option>
                <option value="important_not_urgent">Important, Not Urgent (Schedule)</option>
                <option value="urgent_not_important">Urgent, Not Important (Delegate)</option>
                <option value="neither">Neither / Casual (Backlog)</option>
              </select>
            </div>
          </div>

          {/* Core Grid of Tasks */}
          {filteredTasks.length === 0 ? (
            <div className="text-center py-12 px-4 border border-dashed border-slate-200 rounded-2xl">
              <HelpCircle className="w-10 h-10 text-slate-300 mx-auto mb-3" />
              <h3 className="text-slate-700 font-bold text-sm">No matched directives found.</h3>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                Try adjusting your search filters, or click "Log Directive" to launch a new high-urgency task.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredTasks.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  onToggleComplete={handleToggleComplete}
                  onDelete={handleDelete}
                  onEdit={(t) => {
                    setTaskToEdit(t);
                    setIsFormOpen(true);
                  }}
                  onBreakdown={runAIBreakdown}
                  onToggleSubtask={handleToggleSubtask}
                  breakdownLoading={!!breakdownLoadingMap[task.id]}
                />
              ))}
            </div>
          )}
        </div>

        {/* Bottom motivational banner */}
        <footer className="text-center text-[11px] text-slate-400 font-mono py-8 border-t border-slate-200">
          🛡️ Built to prevent procrastination disaster. Optimized via Gemini-3.5-Flash.
        </footer>
      </main>
    </div>
  );
}
