import express from "express";
import path from "path";
import dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

// Load environment variables
dotenv.config();

// Initialize Express
const app = express();
const PORT = 3000;

// Middleware
app.use(express.json());

// Initialize Gemini Client
const apiKey = process.env.GEMINI_API_KEY;
let aiClient: GoogleGenAI | null = null;

if (apiKey) {
  try {
    aiClient = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
    console.log("Successfully initialized server-side Gemini AI client.");
  } catch (error) {
    console.error("Error initializing Gemini client:", error);
  }
} else {
  console.warn("GEMINI_API_KEY is missing from environment. Using fallback heuristics for all AI features.");
}

// Resilient helper to execute model calls with retries for transient 503/429 errors
async function generateContentWithRetry(params: { model: string; contents: string; config: any }, maxRetries = 2, delayMs = 1200) {
  if (!aiClient) {
    throw new Error("Gemini AI client is not initialized.");
  }

  let attempt = 0;
  while (true) {
    try {
      return await aiClient.models.generateContent(params);
    } catch (error: any) {
      attempt++;
      const errMsg = error?.message || String(error);
      const isRetryable = 
        error?.status === 503 || 
        error?.code === 503 || 
        error?.status === 429 || 
        error?.code === 429 || 
        errMsg.includes("503") || 
        errMsg.includes("429") || 
        errMsg.includes("UNAVAILABLE") ||
        errMsg.includes("ResourceExhausted") ||
        errMsg.includes("high demand");

      if (isRetryable && attempt <= maxRetries) {
        const backoff = delayMs * Math.pow(2, attempt - 1);
        console.warn(`[Gemini API] Retryable error encountered (attempt ${attempt}/${maxRetries}): ${errMsg}. Retrying in ${backoff}ms...`);
        await new Promise(resolve => setTimeout(resolve, backoff));
      } else {
        throw error;
      }
    }
  }
}

// Helper to check if task is overdue/urgent
function getDeadlineDetails(deadlineStr: string) {
  const now = new Date();
  const deadline = new Date(deadlineStr);
  const diffMs = deadline.getTime() - now.getTime();
  const diffHrs = diffMs / (1000 * 60 * 60);
  return { diffHrs, isOverdue: diffHrs < 0 };
}

// API Routes

// Health Check
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", aiConfigured: !!aiClient });
});

// 1. AI Task Prioritization Endpoint
app.post("/api/prioritize", async (req, res) => {
  const { tasks } = req.body;

  if (!tasks || !Array.isArray(tasks) || tasks.length === 0) {
    return res.json({ success: true, prioritizations: [] });
  }

  // Fallback heuristic function
  const getFallbackPrioritization = () => {
    const sorted = [...tasks].sort((a, b) => {
      const aTime = new Date(a.deadline).getTime();
      const bTime = new Date(b.deadline).getTime();
      return aTime - bTime;
    });

    return sorted.map((task, index) => {
      const { diffHrs, isOverdue } = getDeadlineDetails(task.deadline);
      let quadrant: 'urgent_important' | 'important_not_urgent' | 'urgent_not_important' | 'neither' = 'important_not_urgent';
      let score = 50;

      if (isOverdue) {
        quadrant = 'urgent_important';
        score = 99;
      } else if (diffHrs < 4) {
        quadrant = 'urgent_important';
        score = 90;
      } else if (diffHrs < 12) {
        quadrant = 'urgent_important';
        score = 80;
      } else if (diffHrs < 24) {
        quadrant = 'urgent_not_important';
        score = 70;
      } else if (task.estimatedTime > 4) {
        quadrant = 'important_not_urgent';
        score = 65;
      } else if (diffHrs > 72) {
        quadrant = 'neither';
        score = 25;
      }

      let reason = "";
      if (isOverdue) {
        reason = "Task is already overdue! Take immediate action.";
      } else if (diffHrs < 4) {
        reason = `Extremely tight deadline (due in ${diffHrs.toFixed(1)} hrs). Heavy focus needed.`;
      } else if (diffHrs < 24) {
        reason = `Due within 24 hours. Plan to complete soon.`;
      } else {
        reason = `Sufficient buffer time (${(diffHrs / 24).toFixed(1)} days left). Pace yourself.`;
      }

      return {
        id: task.id,
        priorityRank: index + 1,
        urgencyScore: score,
        reason,
        quadrant
      };
    });
  };

  if (!aiClient) {
    console.log("Using fallback for prioritization (No API Key)");
    return res.json({ success: true, prioritizations: getFallbackPrioritization(), isFallback: true });
  }

  try {
    const formattedTaskList = tasks.map(t => ({
      id: t.id,
      title: t.title,
      deadline: t.deadline,
      estimatedTimeHours: t.estimatedTime,
      notes: t.notes || "",
      completed: t.completed
    }));

    const prompt = `You are "The Last-Minute Life Saver" task brain.
Analyze this list of tasks and rank them by urgency and importance using Eisenhower Matrix logic (Urgent & Important, Important but Not Urgent, Urgent but Not Important, Neither).
Return a structured array ranking all tasks. Give highest rank (priorityRank: 1) to the most critical task.

Current Date/Time reference: ${new Date().toISOString()} (Local server time: ${new Date().toString()})

Tasks to rank:
${JSON.stringify(formattedTaskList, null, 2)}

Ensure EVERY task ID in the list is returned in the response array. Ensure the priorityRank goes from 1 to N, unique, with no skips.`;

    const response = await generateContentWithRetry({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are a pragmatic, high-efficiency productivity AI coach. You prioritize tasks based on deadlines, estimated effort, and real real-world urgency. Be strict but highly motivating.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING, description: "The exact matching task ID provided" },
              priorityRank: { type: Type.INTEGER, description: "Rank index starting at 1 (highest priority)" },
              urgencyScore: { type: Type.INTEGER, description: "An urgency/importance score from 1 (lowest) to 100 (highest)" },
              reason: { type: Type.STRING, description: "A punchy, realistic, direct 1-line explanation for this ranking" },
              quadrant: { 
                type: Type.STRING, 
                description: "Must be exactly one of: 'urgent_important', 'important_not_urgent', 'urgent_not_important', 'neither'" 
              }
            },
            required: ["id", "priorityRank", "urgencyScore", "reason", "quadrant"]
          }
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini API");
    }

    const prioritizations = JSON.parse(text);
    return res.json({ success: true, prioritizations, isFallback: false });
  } catch (error) {
    console.error("Gemini prioritization failed, using heuristic fallback:", error);
    return res.json({ success: true, prioritizations: getFallbackPrioritization(), isFallback: true });
  }
});

// 2. AI Task Breakdown Endpoint
app.post("/api/breakdown", async (req, res) => {
  const { task } = req.body;

  if (!task) {
    return res.status(400).json({ error: "Missing task details" });
  }

  // Fallback heuristic function
  const getFallbackBreakdown = () => {
    const hours = task.estimatedTime;
    const stepsCount = hours > 4 ? 5 : 3;
    const subTasks = [];
    const mainDeadline = new Date(task.deadline);
    const now = new Date();
    const totalTimeMs = mainDeadline.getTime() - now.getTime();

    for (let i = 1; i <= stepsCount; i++) {
      let title = "";
      switch (i) {
        case 1:
          title = `Research & outline initial structure for ${task.title}`;
          break;
        case 2:
          title = `Draft core content and implement initial blocks`;
          break;
        case 3:
          title = stepsCount === 3 ? `Review, polish, and submit` : `Build second half of the deliverables`;
          break;
        case 4:
          title = `Integration and fine-tuning details`;
          break;
        case 5:
          title = `Final review, checklist check, and submission`;
          break;
      }

      // Distribute mini-deadlines evenly before the parent deadline
      const stepPercent = i / (stepsCount + 1);
      const subDeadlineMs = now.getTime() + (totalTimeMs * stepPercent);
      const subDeadlineDate = new Date(Math.max(now.getTime() + 10 * 60 * 1000, subDeadlineMs));

      // Human readable date string
      const deadlineStr = subDeadlineDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + 
        " (" + subDeadlineDate.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ")";

      subTasks.push({
        id: `sub-${task.id}-${i}-${Math.random().toString(36).substr(2, 4)}`,
        title,
        deadline: deadlineStr,
        completed: false
      });
    }
    return subTasks;
  };

  if (!aiClient) {
    console.log("Using fallback for task breakdown (No API Key)");
    return res.json({ success: true, subTasks: getFallbackBreakdown(), isFallback: true });
  }

  try {
    const prompt = `You are "The Last-Minute Life Saver" breakdown engine.
A user has a big task that takes ${task.estimatedTime} hours. We need to split it into 3 to 5 highly actionable, manageable bite-sized subtasks.
Each subtask needs a relative or descriptive human-friendly mini-deadline that sits chronologically BEFORE the main deadline (${task.deadline}).

Main Task:
Title: ${task.title}
Estimated time: ${task.estimatedTime} hours
Notes: ${task.notes || "None"}
Main Deadline: ${task.deadline}
Current Time: ${new Date().toISOString()}

Generate a list of 3 to 5 concrete steps. Make each step's title practical, direct, and actionable. Provide specific micro-milestone deadlines relative to the current time and remaining time before the main deadline. (e.g., 'In 1 hour', 'Tonight by 8 PM', 'By Tuesday morning').`;

    const response = await generateContentWithRetry({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are an expert project manager and procrastination-busting coach. You slice big, overwhelming tasks into small, non-scary, atomic physical actions that are impossible to procrastinate on.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: "Clear, physical action verb task title (e.g., 'Outline the introduction on paper')" },
              deadline: { type: Type.STRING, description: "A descriptive mini-deadline that occurs BEFORE the main deadline (e.g., 'In 2 hours', 'Tonight by 9 PM', 'By 10:00 AM tomorrow')" }
            },
            required: ["title", "deadline"]
          }
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty breakdown response");
    }

    const rawSubtasks = JSON.parse(text);
    const subTasks = rawSubtasks.map((st: any, index: number) => ({
      id: `sub-${task.id}-${index}-${Math.random().toString(36).substr(2, 4)}`,
      title: st.title,
      deadline: st.deadline,
      completed: false
    }));

    return res.json({ success: true, subTasks, isFallback: false });
  } catch (error) {
    console.error("Gemini breakdown failed, using fallback:", error);
    return res.json({ success: true, subTasks: getFallbackBreakdown(), isFallback: true });
  }
});

// 3. Today's Focus Dashboard Endpoint
app.post("/api/focus", async (req, res) => {
  const { tasks, freeHours, currentTime } = req.body;

  const hoursAvailable = Number(freeHours) || 4;

  const getFallbackFocus = () => {
    const uncompleted = (tasks || []).filter((t: any) => !t.completed);
    // Sort by urgency/proximity
    const sorted = [...uncompleted].sort((a: any, b: any) => {
      const aTime = new Date(a.deadline).getTime();
      const bTime = new Date(b.deadline).getTime();
      return aTime - bTime;
    });

    const top3 = sorted.slice(0, 3);
    const topTaskIds = top3.map(t => t.id);
    const reasons: Record<string, string> = {};
    top3.forEach((t, i) => {
      reasons[t.id] = `This is due soonest (rank ${i + 1}) and requires immediate focus to avoid missing your deadline.`;
    });

    return {
      topTaskIds,
      reasons,
      dailyQuote: "Procrastination makes easy things hard, and hard things harder. Start on your first task right now!",
      timeManagementStrategy: `With ${hoursAvailable} hours available today, spend ${Math.min(hoursAvailable, 1.5).toFixed(1)} hours on your top task, and allocate the rest to secondary review.`
    };
  };

  if (!tasks || !Array.isArray(tasks) || tasks.length === 0) {
    return res.json({
      success: true,
      focus: {
        topTaskIds: [],
        reasons: {},
        dailyQuote: "No tasks logged yet! Add your upcoming deadlines to start beating the clock.",
        timeManagementStrategy: "Add a task below, state your free hours, and we'll calculate your custom focus strategy."
      }
    });
  }

  if (!aiClient) {
    console.log("Using fallback for today's focus (No API Key)");
    return res.json({ success: true, focus: getFallbackFocus(), isFallback: true });
  }

  try {
    const uncompletedTasks = tasks.filter(t => !t.completed).map(t => ({
      id: t.id,
      title: t.title,
      deadline: t.deadline,
      estimatedTime: t.estimatedTime,
      notes: t.notes || "",
      aiRank: t.aiAnalysis?.priorityRank || 99
    }));

    if (uncompletedTasks.length === 0) {
      return res.json({
        success: true,
        focus: {
          topTaskIds: [],
          reasons: {},
          dailyQuote: "All tasks completed! You are completely safe and ahead of schedule. Go enjoy your free time!",
          timeManagementStrategy: "No tasks left to plan. You have conquered today!"
        }
      });
    }

    const prompt = `You are the master scheduler for "The Last-Minute Life Saver".
The user has ${hoursAvailable} hours of focused free time today to work on tasks.
Analyze this list of upcoming uncompleted tasks and pick the absolute TOP 3 tasks they should focus on right now to survive their deadlines.

Current Time: ${currentTime || new Date().toISOString()}

Tasks List:
${JSON.stringify(uncompletedTasks, null, 2)}

Provide your selection in a structured format containing topTaskIds, custom rationale, an inspiring procrastination-busting quote, and an actionable time allocation strategy (distributing their ${hoursAvailable} free hours among these tasks).`;

    const response = await generateContentWithRetry({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are an aggressive but friendly productivity master. You make tough scheduling decisions, telling users exactly what to work on first based on deadline imminence and available working hours.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            topTasks: {
              type: Type.ARRAY,
              description: "Array of top 1 to 3 task selections in order of absolute priority",
              items: {
                type: Type.OBJECT,
                properties: {
                  taskId: { type: Type.STRING, description: "The exact matching task ID" },
                  reason: { type: Type.STRING, description: "A compelling, urgency-driven reason why they MUST work on this today" }
                },
                required: ["taskId", "reason"]
              }
            },
            dailyQuote: { type: Type.STRING, description: "An ultra-punchy, funny, or motivating procrastination-crushing quote" },
            timeManagementStrategy: { type: Type.STRING, description: "A realistic breakdown of how to divide their stated free hours among the top tasks today" }
          },
          required: ["topTasks", "dailyQuote", "timeManagementStrategy"]
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini focus endpoint");
    }

    const rawFocus = JSON.parse(text);
    
    // Map array to dictionary object for easier consumption
    const topTaskIds = rawFocus.topTasks.map((item: any) => item.taskId);
    const reasons: Record<string, string> = {};
    rawFocus.topTasks.forEach((item: any) => {
      reasons[item.taskId] = item.reason;
    });

    return res.json({
      success: true,
      focus: {
        topTaskIds,
        reasons,
        dailyQuote: rawFocus.dailyQuote,
        timeManagementStrategy: rawFocus.timeManagementStrategy
      },
      isFallback: false
    });
  } catch (error) {
    console.error("Gemini focus failed, using fallback:", error);
    return res.json({ success: true, focus: getFallbackFocus(), isFallback: true });
  }
});

// 4. Context-Aware Nudge Endpoint
app.post("/api/nudge", async (req, res) => {
  const { taskTitle, timeLeftString, estimatedTime } = req.body;

  if (!taskTitle || !timeLeftString) {
    return res.status(400).json({ error: "Missing required nudge arguments" });
  }

  const getFallbackNudge = () => {
    return `Tick tock! "${taskTitle}" is due in ${timeLeftString}. You estimated it will take ${estimatedTime} hours — drop everything and start right now!`;
  };

  if (!aiClient) {
    return res.json({ success: true, nudgeMessage: getFallbackNudge(), isFallback: true });
  }

  try {
    const prompt = `Write a highly customized, ultra-specific, non-generic nudge message for a user who is procrastinating.
Task Title: "${taskTitle}"
Time Left: ${timeLeftString}
Estimated duration needed: ${estimatedTime} hours

Make it punchy, funny, slightly alarming but friendly (e.g., "The clock is ticking! You have only ${timeLeftString} left for '${taskTitle}' which needs ${estimatedTime} hours. If you start this second, you can still finish without pulling an all-nighter!"). Keep it under 150 characters. No markdown, just plain text.`;

    const response = await generateContentWithRetry({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are the ultimate procrastination coach. You deliver high-urgency, personalized, witty prompts that make people take immediate physical action.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            nudgeMessage: { type: Type.STRING, description: "Punchy, funny action-oriented nudge text" }
          },
          required: ["nudgeMessage"]
        }
      }
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty nudge text");
    }

    const data = JSON.parse(text);
    return res.json({ success: true, nudgeMessage: data.nudgeMessage, isFallback: false });
  } catch (error) {
    console.error("Gemini nudge failed, using fallback:", error);
    return res.json({ success: true, nudgeMessage: getFallbackNudge(), isFallback: true });
  }
});


// Vite Dev / Prod Handling
async function startViteMiddleware() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
    console.log("Vite development middleware mounted.");
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    // Support SPA routing
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log("Static files served from /dist in production mode.");
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`The Last-Minute Life Saver server is running on http://localhost:${PORT}`);
  });
}

startViteMiddleware().catch((err) => {
  console.error("Failed to start server with Vite middleware:", err);
});
