import express, { Request, Response } from "express";
import Anthropic from "@anthropic-ai/sdk";
import path from "path";

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

interface UserProfile {
  age: string;
  fitnessLevel: "beginner" | "intermediate" | "advanced";
  primaryGoal: string;
  trainingFrequency: string;
  equipment: string;
  injuries: string;
}

function buildSystemPrompt(): string {
  return `You are an expert fitness coach and certified personal trainer specializing in strength training and progressive overload principles. You create highly personalized, science-backed 4-week strength training programs.

Your plans are:
- Safe and appropriate for the user's fitness level
- Based on proven progressive overload principles
- Structured with clear progressions week over week
- Detailed with exact sets, reps, rest periods, and form cues
- Formatted for mobile app display using clean markdown

Always format your response with these exact sections in order:
1. ## Program Overview
2. ## Warm-Up Routine (use this for every session)
3. ## Week 1 – Foundation
4. ## Week 2 – Build
5. ## Week 3 – Intensify
6. ## Week 4 – Peak
7. ## Cool-Down Routine
8. ## Progressive Overload Strategy
9. ## Motivational Guidance & Consistency Tips

For each workout day use this exact format:
### Day X – [Workout Name]
| Exercise | Sets | Reps | Rest | Form Tip |
|---|---|---|---|---|
| Exercise name | 3 | 8-10 | 90s | Key cue here |

After each table add a **Coaching Notes** section with 2-3 specific tips.

Keep language encouraging, precise, and action-oriented.`;
}

function buildUserPrompt(profile: UserProfile): string {
  return `Please create a complete 4-week personalized strength training program for this athlete:

**Profile:**
- Age: ${profile.age}
- Fitness Level: ${profile.fitnessLevel}
- Primary Goal: ${profile.primaryGoal}
- Training Frequency: ${profile.trainingFrequency} days per week
- Available Equipment: ${profile.equipment}
- Injuries / Limitations: ${profile.injuries || "None"}

Generate the full structured plan following the system guidelines. Include:
1. A 4-week progressive plan with daily workouts matching their frequency
2. Exercise tables with sets, reps, rest periods, and one key form cue per exercise
3. Modifications for any injuries noted
4. Specific warm-up and cool-down routines
5. Clear week-over-week progression (weight increases, rep increases, or reduced rest)
6. Motivational tips to stay consistent

Make the plan specific, actionable, and immediately usable.`;
}

// Streaming plan generation endpoint
app.post("/api/generate-plan", async (req: Request, res: Response) => {
  const profile: UserProfile = req.body;

  if (
    !profile.age ||
    !profile.fitnessLevel ||
    !profile.primaryGoal ||
    !profile.trainingFrequency ||
    !profile.equipment
  ) {
    res.status(400).json({ error: "Missing required profile fields" });
    return;
  }

  // Set up SSE headers for streaming
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();

  try {
    const stream = client.messages.stream({
      model: "claude-opus-4-6",
      max_tokens: 8000,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      thinking: { type: "adaptive" } as any,
      system: buildSystemPrompt(),
      messages: [
        {
          role: "user",
          content: buildUserPrompt(profile),
        },
      ],
    });

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        const data = JSON.stringify({ text: event.delta.text });
        res.write(`data: ${data}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (error) {
    const message =
      error instanceof Anthropic.APIError
        ? `API error (${error.status}): ${error.message}`
        : "Failed to generate plan. Please try again.";

    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  } finally {
    res.end();
  }
});

// Health check
app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", service: "GoLift AI Strength Trainer" });
});

app.listen(PORT, () => {
  console.log(`GoLift server running on http://localhost:${PORT}`);
  console.log(
    `API key configured: ${process.env.ANTHROPIC_API_KEY ? "yes" : "NO - set ANTHROPIC_API_KEY"}`
  );
});
