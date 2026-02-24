const API_BASE = "";

let currentUserId = null;

const els = {
  userNameInput: document.getElementById("user-name-input"),
  addUserBtn: document.getElementById("add-user-btn"),
  userList: document.getElementById("user-list"),
  currentUsername: document.getElementById("current-username"),
  motivationText: document.getElementById("motivation-text"),
  statCompleted: document.getElementById("stat-completed"),
  statPending: document.getElementById("stat-pending"),
  statPoints: document.getElementById("stat-points"),
  statUpcoming: document.getElementById("stat-upcoming"),
  taskForm: document.getElementById("task-form"),
  taskTitleInput: document.getElementById("task-title-input"),
  taskDeadlineInput: document.getElementById("task-deadline-input"),
  taskPointsInput: document.getElementById("task-points-input"),
  taskList: document.getElementById("task-list"),
  milestoneForm: document.getElementById("milestone-form"),
  milestoneTitleInput: document.getElementById("milestone-title-input"),
  milestoneList: document.getElementById("milestone-list"),
  milestoneProgressFill: document.getElementById("milestone-progress-fill"),
  milestoneProgressText: document.getElementById("milestone-progress"),
  noteForm: document.getElementById("note-form"),
  noteContentInput: document.getElementById("note-content-input"),
  noteList: document.getElementById("note-list"),
  leaderboardList: document.getElementById("leaderboard-list"),
  upcomingList: document.getElementById("upcoming-list"),
};

function formatDate(dateStr) {
  if (!dateStr) return "No deadline";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "No deadline";
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

function relativeDateLabel(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const diffMs = d.setHours(0, 0, 0, 0) - now.setHours(0, 0, 0, 0);
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "tomorrow";
  if (diffDays === -1) return "yesterday";
  if (diffDays > 1) return `in ${diffDays} days`;
  return `${Math.abs(diffDays)} days ago`;
}

async function api(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
    },
    ...options,
  });
  if (!res.ok) {
    let message = "Request failed";
    try {
      const body = await res.json();
      if (body && body.error) {
        message = body.error;
      }
    } catch {
      message = res.statusText || message;
    }
    throw new Error(message);
  }
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function loadUsers(selectIdIfAvailable = true) {
  const users = await api("/api/users");

  els.userList.innerHTML = "";
  users.forEach((user) => {
    const btn = document.createElement("button");
    btn.className = "user-chip";
    if (user.id === currentUserId) {
      btn.classList.add("active");
    }
    const nameSpan = document.createElement("span");
    nameSpan.textContent = user.name;
    const small = document.createElement("small");
    small.textContent = `${user.totalPoints ?? 0} pts`;
    btn.appendChild(nameSpan);
    btn.appendChild(small);
    btn.addEventListener("click", () => {
      setCurrentUser(user.id);
    });
    els.userList.appendChild(btn);
  });

  if (selectIdIfAvailable && !currentUserId && users.length) {
    const savedId = Number(localStorage.getItem("studyDuelUserId") || "0");
    const existing = users.find((u) => u.id === savedId) || users[0];
    setCurrentUser(existing.id);
  }

  if (!users.length) {
    els.currentUsername.textContent = "Welcome, Challenger";
    els.motivationText.textContent =
      "Create two profiles and see who stays more consistent.";
  }

  return users;
}

function updateUserSwitcherActiveState(users) {
  const chips = els.userList.querySelectorAll(".user-chip");
  chips.forEach((chip, index) => {
    const user = users[index];
    if (!user) return;
    if (user.id === currentUserId) {
      chip.classList.add("active");
    } else {
      chip.classList.remove("active");
    }
  });
}

async function setCurrentUser(userId) {
  currentUserId = userId;
  localStorage.setItem("studyDuelUserId", String(userId));

  const summary = await api(`/api/users/${userId}/summary`);
  const { user, stats } = summary;

  els.currentUsername.textContent = user.name;
  if (stats.completedTasks === 0 && stats.pendingTasks === 0) {
    els.motivationText.textContent =
      "Start with one tiny task. Momentum beats intensity.";
  } else if (stats.completedTasks > stats.pendingTasks) {
    els.motivationText.textContent =
      "You’re ahead of your tasks. Take a proud breath and keep going.";
  } else {
    els.motivationText.textContent =
      "Pending tasks are just future wins. Chip away one by one.";
  }

  els.statCompleted.textContent = stats.completedTasks;
  els.statPending.textContent = stats.pendingTasks;
  els.statPoints.textContent = stats.totalPoints ?? 0;
  els.statUpcoming.textContent = stats.upcomingTasks.length;

  await Promise.all([
    loadTasks(),
    loadMilestones(),
    loadNotes(),
    loadLeaderboard(),
    renderUpcoming(stats.upcomingTasks),
  ]);

  const users = await api("/api/users");
  updateUserSwitcherActiveState(users);
}

async function onAddUser() {
  const name = (els.userNameInput.value || "").trim();
  if (!name) return;
  try {
    const user = await api("/api/users", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    els.userNameInput.value = "";
    const users = await loadUsers(false);
    if (!currentUserId || user.id === currentUserId || users.length <= 2) {
      await setCurrentUser(user.id);
    }
  } catch (err) {
    alert(err.message);
  }
}

async function loadTasks() {
  if (!currentUserId) {
    els.taskList.innerHTML =
      '<li class="muted">Create or select a user to start adding tasks.</li>';
    return;
  }
  const tasks = await api(`/api/tasks?userId=${currentUserId}`);
  els.taskList.innerHTML = "";

  if (!tasks.length) {
    els.taskList.innerHTML =
      '<li class="muted">No tasks yet. Add one to start the duel.</li>';
    return;
  }

  tasks
    .slice()
    .sort((a, b) => {
      if (a.completed !== b.completed) {
        return a.completed ? 1 : -1;
      }
      const ad = a.deadline ? new Date(a.deadline) : null;
      const bd = b.deadline ? new Date(b.deadline) : null;
      if (ad && bd) return ad - bd;
      if (ad) return -1;
      if (bd) return 1;
      return 0;
    })
    .forEach((task) => {
      const li = document.createElement("li");
      li.className = "item";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = task.completed;
      checkbox.addEventListener("change", async () => {
        try {
          await api(`/api/tasks/${task.id}`, {
            method: "PUT",
            body: JSON.stringify({ completed: checkbox.checked }),
          });
          await setCurrentUser(currentUserId);
        } catch (err) {
          alert(err.message);
        }
      });

      const main = document.createElement("div");
      main.className = "item-main";
      const title = document.createElement("div");
      title.className = "item-title";
      title.textContent = task.title;
      if (task.completed) {
        title.style.textDecoration = "line-through";
        title.style.opacity = "0.7";
      }

      const meta = document.createElement("div");
      meta.className = "item-meta";

      const pointsTag = document.createElement("span");
      pointsTag.className = "tag";
      pointsTag.textContent = `+${task.points} pts`;

      const deadlineTag = document.createElement("span");
      deadlineTag.className = "tag tag-soft";
      if (task.deadline) {
        const rel = relativeDateLabel(task.deadline);
        deadlineTag.textContent = `${formatDate(task.deadline)}${rel ? ` · ${rel}` : ""}`;
      } else {
        deadlineTag.textContent = "No deadline";
      }

      meta.appendChild(pointsTag);
      meta.appendChild(deadlineTag);

      main.appendChild(title);
      main.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "item-actions";

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "chip-button danger";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", async () => {
        if (!confirm("Delete this task?")) return;
        try {
          await api(`/api/tasks/${task.id}`, { method: "DELETE" });
          await setCurrentUser(currentUserId);
        } catch (err) {
          alert(err.message);
        }
      });

      actions.appendChild(deleteBtn);

      li.appendChild(checkbox);
      li.appendChild(main);
      li.appendChild(actions);

      els.taskList.appendChild(li);
    });
}

async function loadMilestones() {
  if (!currentUserId) {
    els.milestoneList.innerHTML =
      '<li class="muted">Create or select a user to set milestones.</li>';
    els.milestoneProgressFill.style.width = "0%";
    els.milestoneProgressText.textContent = "0 / 0 achieved";
    return;
  }
  const milestones = await api(`/api/milestones?userId=${currentUserId}`);
  els.milestoneList.innerHTML = "";

  if (!milestones.length) {
    els.milestoneList.innerHTML =
      '<li class="muted">No milestones yet. Add a big checkpoint.</li>';
    els.milestoneProgressFill.style.width = "0%";
    els.milestoneProgressText.textContent = "0 / 0 achieved";
    return;
  }

  const achievedCount = milestones.filter((m) => m.achieved).length;
  const ratio = milestones.length ? achievedCount / milestones.length : 0;
  els.milestoneProgressFill.style.width = `${Math.round(ratio * 100)}%`;
  els.milestoneProgressText.textContent = `${achievedCount} / ${milestones.length} achieved`;

  milestones
    .slice()
    .sort((a, b) => {
      if (a.achieved !== b.achieved) return a.achieved ? 1 : -1;
      return new Date(a.createdAt) - new Date(b.createdAt);
    })
    .forEach((milestone) => {
      const li = document.createElement("li");
      li.className = "item";

      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = milestone.achieved;
      checkbox.addEventListener("change", async () => {
        try {
          await api(`/api/milestones/${milestone.id}`, {
            method: "PUT",
            body: JSON.stringify({ achieved: checkbox.checked }),
          });
          await loadMilestones();
        } catch (err) {
          alert(err.message);
        }
      });

      const main = document.createElement("div");
      main.className = "item-main";
      const title = document.createElement("div");
      title.className = "item-title";
      title.textContent = milestone.title;
      if (milestone.achieved) {
        title.style.textDecoration = "line-through";
        title.style.opacity = "0.7";
      }

      const meta = document.createElement("div");
      meta.className = "item-meta";
      const tag = document.createElement("span");
      tag.className = "tag tag-soft";
      tag.textContent = milestone.achieved ? "Achieved" : "In progress";
      meta.appendChild(tag);

      main.appendChild(title);
      main.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "item-actions";
      const deleteBtn = document.createElement("button");
      deleteBtn.className = "chip-button danger";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", async () => {
        if (!confirm("Delete this milestone?")) return;
        try {
          await api(`/api/milestones/${milestone.id}`, { method: "DELETE" });
          await loadMilestones();
        } catch (err) {
          alert(err.message);
        }
      });

      actions.appendChild(deleteBtn);

      li.appendChild(checkbox);
      li.appendChild(main);
      li.appendChild(actions);

      els.milestoneList.appendChild(li);
    });
}

async function loadNotes() {
  if (!currentUserId) {
    els.noteList.innerHTML =
      '<li class="muted">Create or select a user to start saving notes.</li>';
    return;
  }
  const notes = await api(`/api/notes?userId=${currentUserId}`);
  els.noteList.innerHTML = "";

  if (!notes.length) {
    els.noteList.innerHTML =
      '<li class="muted">No notes yet. Jot down a quick insight.</li>';
    return;
  }

  notes
    .slice()
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
    .forEach((note) => {
      const li = document.createElement("li");
      li.className = "item";

      const main = document.createElement("div");
      main.className = "item-main";
      const content = document.createElement("div");
      content.className = "item-title";
      content.textContent = note.content;

      const meta = document.createElement("div");
      meta.className = "item-meta";
      const tag = document.createElement("span");
      tag.className = "tag tag-soft";
      tag.textContent = `Updated ${formatDate(note.updatedAt)}`;
      meta.appendChild(tag);

      main.appendChild(content);
      main.appendChild(meta);

      const actions = document.createElement("div");
      actions.className = "item-actions";

      const editBtn = document.createElement("button");
      editBtn.className = "chip-button primary";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", async () => {
        const next = prompt("Edit note:", note.content);
        if (next == null) return;
        const trimmed = next.trim();
        if (!trimmed) {
          alert("Note cannot be empty.");
          return;
        }
        try {
          await api(`/api/notes/${note.id}`, {
            method: "PUT",
            body: JSON.stringify({ content: trimmed }),
          });
          await loadNotes();
        } catch (err) {
          alert(err.message);
        }
      });

      const deleteBtn = document.createElement("button");
      deleteBtn.className = "chip-button danger";
      deleteBtn.textContent = "Delete";
      deleteBtn.addEventListener("click", async () => {
        if (!confirm("Delete this note?")) return;
        try {
          await api(`/api/notes/${note.id}`, { method: "DELETE" });
          await loadNotes();
        } catch (err) {
          alert(err.message);
        }
      });

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      li.appendChild(main);
      li.appendChild(actions);

      els.noteList.appendChild(li);
    });
}

async function loadLeaderboard() {
  const users = await api("/api/leaderboard");
  els.leaderboardList.innerHTML = "";

  if (!users.length) {
    els.leaderboardList.innerHTML =
      '<li class="muted">Add two users to start the duel.</li>';
    return;
  }

  users.forEach((user, index) => {
    const li = document.createElement("li");
    li.className = "leaderboard-item";
    const name = document.createElement("span");
    name.innerHTML =
      index === 0
        ? `<strong>${user.name}</strong>`
        : `<span>${user.name}</span>`;
    const score = document.createElement("span");
    score.className = "leaderboard-score";
    score.textContent = `${user.totalPoints ?? 0} pts`;
    li.appendChild(name);
    li.appendChild(score);
    els.leaderboardList.appendChild(li);
  });
}

async function renderUpcoming(upcomingTasks) {
  els.upcomingList.innerHTML = "";
  if (!upcomingTasks || !upcomingTasks.length) {
    els.upcomingList.innerHTML =
      '<li class="muted">No upcoming deadlines. Plan something small.</li>';
    return;
  }

  upcomingTasks.forEach((task) => {
    const li = document.createElement("li");
    li.className = "item";

    const main = document.createElement("div");
    main.className = "item-main";
    const title = document.createElement("div");
    title.className = "item-title";
    title.textContent = task.title;

    const meta = document.createElement("div");
    meta.className = "item-meta";
    const deadlineTag = document.createElement("span");
    deadlineTag.className = "tag";
    const rel = relativeDateLabel(task.deadline);
    deadlineTag.textContent = `${formatDate(task.deadline)}${rel ? ` · ${rel}` : ""}`;

    const pointsTag = document.createElement("span");
    pointsTag.className = "tag tag-soft";
    pointsTag.textContent = `+${task.points} pts`;

    meta.appendChild(deadlineTag);
    meta.appendChild(pointsTag);

    main.appendChild(title);
    main.appendChild(meta);

    li.appendChild(main);
    els.upcomingList.appendChild(li);
  });
}

function wireEvents() {
  els.addUserBtn.addEventListener("click", () => {
    onAddUser();
  });

  els.userNameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      onAddUser();
    }
  });

  els.taskForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUserId) {
      alert("Create or select a user first.");
      return;
    }
    const title = (els.taskTitleInput.value || "").trim();
    const deadline = els.taskDeadlineInput.value || null;
    const points = Number(els.taskPointsInput.value || "10") || 10;
    if (!title) return;
    try {
      await api("/api/tasks", {
        method: "POST",
        body: JSON.stringify({
          userId: currentUserId,
          title,
          deadline,
          points,
        }),
      });
      els.taskTitleInput.value = "";
      els.taskDeadlineInput.value = "";
      els.taskPointsInput.value = String(points);
      await setCurrentUser(currentUserId);
    } catch (err) {
      alert(err.message);
    }
  });

  els.milestoneForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUserId) {
      alert("Create or select a user first.");
      return;
    }
    const title = (els.milestoneTitleInput.value || "").trim();
    if (!title) return;
    try {
      await api("/api/milestones", {
        method: "POST",
        body: JSON.stringify({
          userId: currentUserId,
          title,
        }),
      });
      els.milestoneTitleInput.value = "";
      await loadMilestones();
    } catch (err) {
      alert(err.message);
    }
  });

  els.noteForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!currentUserId) {
      alert("Create or select a user first.");
      return;
    }
    const content = (els.noteContentInput.value || "").trim();
    if (!content) return;
    try {
      await api("/api/notes", {
        method: "POST",
        body: JSON.stringify({
          userId: currentUserId,
          content,
        }),
      });
      els.noteContentInput.value = "";
      await loadNotes();
    } catch (err) {
      alert(err.message);
    }
  });
}

async function bootstrap() {
  wireEvents();
  await loadUsers(true);
  await loadLeaderboard();
}

bootstrap().catch((err) => {
  console.error(err);
});

