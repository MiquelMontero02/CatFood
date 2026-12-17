const mealForm = document.getElementById('meal-form');
const mealDateInput = document.getElementById('meal-date');
const btnNow = document.getElementById('btn-now');
const btnSubmit = document.getElementById('btn-submit');
const lastMealMain = document.getElementById('last-meal-main');
const lastMealSub = document.getElementById('last-meal-sub');
const todayTotalEl = document.getElementById('today-total');
const todaySubEl = document.getElementById('today-sub');
const mealsListEl = document.getElementById('meals-list');
const historyCountEl = document.getElementById('history-count');
const toastEl = document.getElementById('toast');

let currentMeals = [];
let toastTimer = null;

/**
 * Formats a Date object as YYYY-MM-DDTHH:mm in local time for datetime-local inputs.
 */
function toLocalDateTimeInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/**
 * Checks whether two Date objects fall on the same local calendar day.
 */
function isSameLocalDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Formats pouch count in Spanish (e.g. 0.5 -> "0,5 sobre", 1 -> "1 sobre", 1.5 -> "1,5 sobres").
 */
function formatPouches(amount) {
  const formattedNumber = Number.isInteger(amount)
    ? String(amount)
    : String(amount).replace('.', ',');
  const unit = amount === 1 ? 'sobre' : 'sobres';
  return `${formattedNumber} ${unit}`;
}

/**
 * Formats a date relative to today (e.g. "Hoy · 10:15", "Ayer · 20:30", "14 dic · 09:00").
 */
function formatFriendlyDateTime(date) {
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const timeStr = date.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isSameLocalDay(date, now)) {
    return `Hoy · ${timeStr}`;
  }
  if (isSameLocalDay(date, yesterday)) {
    return `Ayer · ${timeStr}`;
  }

  const dayStr = date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  });
  return `${dayStr} · ${timeStr}`;
}

/**
 * Formats elapsed time since a past date in Spanish.
 */
function formatTimeAgo(date) {
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) {
    return 'Programada para más tarde';
  }
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Hace unos segundos';
  if (minutes < 60) return `Hace ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  if (hours < 24) {
    return remMinutes > 0 ? `Hace ${hours} h ${remMinutes} min` : `Hace ${hours} h`;
  }

  const days = Math.floor(hours / 24);
  return days === 1 ? 'Hace 1 día' : `Hace ${days} días`;
}

/**
 * Displays a temporary toast message.
 */
function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, 2600);
}

/**
 * Triggers a short bounce animation on summary values.
 */
function triggerPop(element) {
  element.classList.remove('pop-anim');
  void element.offsetWidth;
  element.classList.add('pop-anim');
}

/**
 * Renders the summary cards and recent meals list.
 */
function renderApp(animateSummary = false) {
  const now = new Date();
  const sorted = [...currentMeals].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  // 1. Última comida
  const pastOrCurrentMeals = sorted.filter((m) => new Date(m.date).getTime() <= Date.now());
  const latestMeal = pastOrCurrentMeals[0] || sorted[0];

  if (!latestMeal) {
    lastMealMain.textContent = 'Sin registros';
    lastMealSub.textContent = 'Añade la primera comida abajo';
  } else {
    const latestDate = new Date(latestMeal.date);
    lastMealMain.textContent = formatFriendlyDateTime(latestDate);
    lastMealSub.textContent = `${formatTimeAgo(latestDate)} · ${formatPouches(latestMeal.pouches)}`;
  }

  // 2. Sobres de hoy
  const todaysMeals = sorted.filter((meal) => isSameLocalDay(new Date(meal.date), now));
  const todayPouches = todaysMeals.reduce((sum, meal) => sum + Number(meal.pouches || 0), 0);
  // Evita errores de coma flotante como 1.5000000002
  const cleanTodayTotal = Math.round(todayPouches * 100) / 100;

  todayTotalEl.textContent = formatPouches(cleanTodayTotal);
  if (todaysMeals.length === 0) {
    todaySubEl.textContent = 'Aún no han comido hoy';
  } else if (todaysMeals.length === 1) {
    todaySubEl.textContent = '1 toma registrada hoy';
  } else {
    todaySubEl.textContent = `${todaysMeals.length} tomas registradas hoy`;
  }

  if (animateSummary) {
    triggerPop(lastMealMain);
    triggerPop(todayTotalEl);
  }

  // 3. Historial reciente
  historyCountEl.textContent = String(sorted.length);
  mealsListEl.innerHTML = '';

  if (sorted.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'empty-state';
    emptyLi.textContent = 'Todavía no hay sobres registrados. ¡Ponles su comidita! 🐱';
    mealsListEl.appendChild(emptyLi);
    return;
  }

  sorted.slice(0, 15).forEach((meal) => {
    const li = document.createElement('li');
    li.className = 'meal-item';

    const info = document.createElement('div');
    info.className = 'meal-info';

    const badge = document.createElement('span');
    badge.className = 'meal-pouch-badge';
    badge.textContent = formatPouches(Number(meal.pouches));

    const dateSpan = document.createElement('span');
    dateSpan.className = 'meal-date-text';
    dateSpan.textContent = formatFriendlyDateTime(new Date(meal.date));

    info.append(badge, dateSpan);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-delete';
    delBtn.title = 'Eliminar registro';
    delBtn.setAttribute('aria-label', 'Eliminar registro');
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => deleteMeal(meal.id));

    li.append(info, delBtn);
    mealsListEl.appendChild(li);
  });
}

async function fetchMeals() {
  try {
    const res = await fetch('/api/meals');
    if (!res.ok) throw new Error('No se pudieron cargar las comidas');
    const data = await res.json();
    currentMeals = Array.isArray(data.meals) ? data.meals : [];
    renderApp(false);
  } catch (err) {
    console.error(err);
    showToast('Error al cargar los registros 😿');
  }
}

async function deleteMeal(id) {
  try {
    const res = await fetch(`/api/meals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error('No se pudo eliminar');
    const data = await res.json();
    currentMeals = data.meals || [];
    renderApp(true);
    showToast('Registro eliminado 🗑️');
  } catch (err) {
    console.error(err);
    showToast('No se pudo eliminar el registro 😿');
  }
}

btnNow.addEventListener('click', () => {
  mealDateInput.value = toLocalDateTimeInputValue(new Date());
  showToast('Hora actualizada a ahora mismo ⚡');
});

mealForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const rawDate = mealDateInput.value;
  const selectedPouch = mealForm.querySelector('input[name="pouches"]:checked');

  if (!rawDate) {
    showToast('Elige una fecha y hora 📅');
    mealDateInput.focus();
    return;
  }

  const parsedDate = new Date(rawDate);
  if (Number.isNaN(parsedDate.getTime())) {
    showToast('Fecha no válida 📅');
    return;
  }

  const pouches = Number(selectedPouch?.value);
  if (pouches !== 0.5 && pouches !== 1) {
    showToast('Selecciona 0,5 o 1 sobre 🥫');
    return;
  }

  btnSubmit.disabled = true;
  try {
    const res = await fetch('/api/meals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: parsedDate.toISOString(),
        pouches,
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Error al guardar');
    }

    const data = await res.json();
    currentMeals = data.meals || [];
    renderApp(true);
    mealDateInput.value = toLocalDateTimeInputValue(new Date());
    showToast(`¡Ñam! Guardado ${formatPouches(pouches)} 🐾`);
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Error al guardar la comida 😿');
  } finally {
    btnSubmit.disabled = false;
  }
});

// Inicialización
mealDateInput.value = toLocalDateTimeInputValue(new Date());
fetchMeals();
setInterval(() => renderApp(false), 60000);
