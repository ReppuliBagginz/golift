/* GoLift – AI Strength Training Planner */

"use strict";

// ─── Pill Selector Logic ──────────────────────────────
document.querySelectorAll(".pill-group").forEach((group) => {
  group.querySelectorAll(".pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      // Deselect siblings
      group.querySelectorAll(".pill").forEach((p) => p.classList.remove("selected"));
      pill.classList.add("selected");

      // Update hidden input
      const hiddenId = group.id.replace("-group", "");
      const hidden = document.getElementById(hiddenId);
      if (hidden) hidden.value = pill.dataset.value || "";
    });
  });
});

// ─── Form Submission ──────────────────────────────────
const form = document.getElementById("profile-form");
const formSection = document.getElementById("form-section");
const planSection = document.getElementById("plan-section");
const planOutput = document.getElementById("plan-output");
const progressBar = document.getElementById("progress-bar");
const progressLabel = document.getElementById("progress-label");
const progressWrap = document.getElementById("progress-bar-wrap");
const formError = document.getElementById("form-error");
const submitBtn = document.getElementById("submit-btn");
const btnText = document.getElementById("btn-text");
const btnSpinner = document.getElementById("btn-spinner");

/** Show inline form error */
function showError(msg) {
  formError.textContent = msg;
  formError.classList.remove("hidden");
}

function clearError() {
  formError.classList.add("hidden");
}

/** Collect & validate form values */
function getProfile() {
  const age = document.getElementById("age").value.trim();
  const fitnessLevel = document.getElementById("fitnessLevel").value;
  const primaryGoal = document.getElementById("primaryGoal").value;
  const trainingFrequency = document.getElementById("trainingFrequency").value;
  const equipment = document.getElementById("equipment").value;
  const injuries = document.getElementById("injuries").value.trim();

  if (!age) return { error: "Please enter your age." };
  if (parseInt(age) < 14 || parseInt(age) > 100) return { error: "Please enter a valid age (14–100)." };
  if (!fitnessLevel) return { error: "Please select your fitness level." };
  if (!primaryGoal) return { error: "Please select your primary goal." };
  if (!trainingFrequency) return { error: "Please select your training frequency." };
  if (!equipment) return { error: "Please select your available equipment." };

  return { profile: { age, fitnessLevel, primaryGoal, trainingFrequency, equipment, injuries } };
}

// ─── Markdown Renderer ────────────────────────────────
let rawMarkdown = "";

function renderMarkdown() {
  const rendered = marked.parse(rawMarkdown);
  planOutput.innerHTML = rendered + '<span class="cursor"></span>';
}

// ─── Progress Animation ───────────────────────────────
let progressInterval = null;
let currentProgress = 0;

const progressStages = [
  { pct: 15, msg: "Analyzing your profile..." },
  { pct: 30, msg: "Designing your workout structure..." },
  { pct: 50, msg: "Programming exercises & progressions..." },
  { pct: 70, msg: "Adding form cues & coaching notes..." },
  { pct: 85, msg: "Finalizing warm-up & cool-down routines..." },
  { pct: 95, msg: "Almost there..." },
];
let stageIdx = 0;

function startProgress() {
  currentProgress = 0;
  stageIdx = 0;
  progressBar.style.width = "0%";
  progressLabel.textContent = "Generating your personalized plan...";

  progressInterval = setInterval(() => {
    if (stageIdx < progressStages.length) {
      const stage = progressStages[stageIdx];
      if (currentProgress < stage.pct) {
        currentProgress = Math.min(currentProgress + 1.2, stage.pct);
        progressBar.style.width = currentProgress + "%";
      } else {
        progressLabel.textContent = stage.msg;
        stageIdx++;
      }
    }
  }, 120);
}

function finishProgress() {
  clearInterval(progressInterval);
  currentProgress = 100;
  progressBar.style.width = "100%";
  progressLabel.textContent = "Your program is ready!";
  setTimeout(() => progressWrap.classList.add("hidden"), 1800);
}

// ─── SSE Stream Handler ───────────────────────────────
async function streamPlan(profile) {
  rawMarkdown = "";
  planOutput.innerHTML = "";

  const response = await fetch("/api/generate-plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `Server error (${response.status})`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });

    // Parse SSE lines
    const lines = buffer.split("\n");
    buffer = lines.pop(); // Keep incomplete line

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const jsonStr = line.slice(6).trim();
      if (!jsonStr) continue;

      let event;
      try { event = JSON.parse(jsonStr); } catch { continue; }

      if (event.error) {
        throw new Error(event.error);
      }

      if (event.text) {
        rawMarkdown += event.text;
        renderMarkdown();
        // Auto-scroll to bottom as content streams in
        window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
      }

      if (event.done) {
        finishProgress();
        // Remove streaming cursor
        const cursor = planOutput.querySelector(".cursor");
        if (cursor) cursor.remove();
      }
    }
  }
}

// ─── Form Submit ──────────────────────────────────────
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearError();

  const result = getProfile();
  if (result.error) {
    showError(result.error);
    return;
  }

  // Switch to loading state
  btnText.textContent = "Generating...";
  btnSpinner.classList.remove("hidden");
  submitBtn.disabled = true;

  // Show plan section
  formSection.classList.add("hidden");
  planSection.classList.remove("hidden");
  progressWrap.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });

  startProgress();

  try {
    await streamPlan(result.profile);
  } catch (err) {
    // Go back to form with error
    formSection.classList.remove("hidden");
    planSection.classList.add("hidden");
    clearInterval(progressInterval);
    showError(err.message || "Something went wrong. Please try again.");
  } finally {
    btnText.textContent = "Generate My Program";
    btnSpinner.classList.add("hidden");
    submitBtn.disabled = false;
  }
});

// ─── Back Button ──────────────────────────────────────
document.getElementById("back-btn").addEventListener("click", () => {
  planSection.classList.add("hidden");
  formSection.classList.remove("hidden");
  clearError();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

// ─── Copy Button ──────────────────────────────────────
document.getElementById("copy-btn").addEventListener("click", async () => {
  const btn = document.getElementById("copy-btn");
  try {
    await navigator.clipboard.writeText(rawMarkdown);
    btn.textContent = "Copied!";
    btn.classList.add("copied");
    setTimeout(() => {
      btn.textContent = "Copy";
      btn.classList.remove("copied");
    }, 2000);
  } catch {
    btn.textContent = "Failed";
    setTimeout(() => { btn.textContent = "Copy"; }, 2000);
  }
});
