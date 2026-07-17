import { initializeApp } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-app.js";
import { getAnalytics, isSupported as analyticsIsSupported } from "https://www.gstatic.com/firebasejs/12.16.0/firebase-analytics.js";
import {
  getAuth,
  setPersistence,
  browserSessionPersistence,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  serverTimestamp,
  doc,
  getDoc,
  getDocs,
  query,
  orderBy,
  limit
} from "https://www.gstatic.com/firebasejs/12.16.0/firebase-firestore.js";

const APP_VERSION = "1.0.0";
const MAX_ADMIN_RECORDS = 3000;
const TABLE_RECORD_LIMIT = 300;
const LOW_RATING_LIMIT = 3;

const firebaseConfig = {
  apiKey: "AIzaSyCaQd6toPJKf8mGjb7yUrWULDBYn23RQEM",
  authDomain: "upa-pesquisa.firebaseapp.com",
  projectId: "upa-pesquisa",
  storageBucket: "upa-pesquisa.firebasestorage.app",
  messagingSenderId: "41005218637",
  appId: "1:41005218637:web:3a96275bae64ebeafc1504",
  measurementId: "G-RY2T0WS6M2"
};

const SECTORS = {
  recepcao: {
    title: "Recepção",
    shortTitle: "Recepção",
    subtitle: "Acolhimento, orientações e organização inicial",
    icon: "🧾",
    reasons: [
      { code: "atendimento_pouco_cordial", label: "Atendimento pouco cordial" },
      { code: "demora_atendimento", label: "Demora para ser atendido" },
      { code: "falta_orientacao", label: "Falta de orientação ou informação" },
      { code: "desorganizacao", label: "Dificuldade na organização do atendimento" }
    ]
  },
  triagem: {
    title: "Triagem",
    shortTitle: "Triagem",
    subtitle: "Escuta, avaliação inicial e classificação de risco",
    icon: "🩺",
    reasons: [
      { code: "demora_triagem", label: "Demora para realizar a triagem" },
      { code: "profissional_pouco_atencioso", label: "Profissional pouco atencioso" },
      { code: "nao_se_sentiu_ouvido", label: "Não se sentiu ouvido ou compreendido" },
      { code: "falta_explicacao_risco", label: "Falta de explicação sobre a classificação de risco" }
    ]
  },
  atendimentoMedico: {
    title: "Atendimento médico",
    shortTitle: "Médico",
    subtitle: "Atenção, cordialidade e explicações durante a consulta",
    icon: "⚕️",
    reasons: [
      { code: "medico_pouco_atencioso", label: "Médico pouco atencioso" },
      { code: "medico_pouco_cordial", label: "Médico pouco cordial" },
      { code: "consulta_rapida_superficial", label: "Consulta muito rápida ou superficial" },
      { code: "falta_explicacao_tratamento", label: "Falta de explicações sobre diagnóstico ou tratamento" }
    ]
  }
};

const RATING_LABELS = {
  1: "Péssimo",
  2: "Ruim",
  3: "Regular",
  4: "Bom",
  5: "Excelente"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

analyticsIsSupported()
  .then((supported) => {
    if (supported) getAnalytics(app);
  })
  .catch(() => {
    // O Analytics é opcional e não interfere no funcionamento do sistema.
  });

setPersistence(auth, browserSessionPersistence).catch(() => {
  // O login continuará funcionando mesmo se o navegador bloquear a persistência.
});

const state = {
  ratings: Object.fromEntries(Object.keys(SECTORS).map((key) => [key, 0])),
  adminProfile: null,
  allEvaluations: [],
  filteredEvaluations: [],
  loadingAdmin: false,
  deferredInstallPrompt: null,
  successTimer: null
};

const elements = {
  surveyView: document.querySelector("#surveyView"),
  adminView: document.querySelector("#adminView"),
  surveySections: document.querySelector("#surveySections"),
  surveyForm: document.querySelector("#surveyForm"),
  submitSurveyBtn: document.querySelector("#submitSurveyBtn"),
  formAlert: document.querySelector("#formAlert"),
  offlineBanner: document.querySelector("#offlineBanner"),
  installBtn: document.querySelector("#installBtn"),
  adminAccessBtn: document.querySelector("#adminAccessBtn"),
  loginDialog: document.querySelector("#loginDialog"),
  loginForm: document.querySelector("#loginForm"),
  closeLoginBtn: document.querySelector("#closeLoginBtn"),
  adminEmail: document.querySelector("#adminEmail"),
  adminPassword: document.querySelector("#adminPassword"),
  togglePasswordBtn: document.querySelector("#togglePasswordBtn"),
  loginAlert: document.querySelector("#loginAlert"),
  loginBtn: document.querySelector("#loginBtn"),
  successDialog: document.querySelector("#successDialog"),
  newSurveyBtn: document.querySelector("#newSurveyBtn"),
  adminWelcome: document.querySelector("#adminWelcome"),
  refreshDataBtn: document.querySelector("#refreshDataBtn"),
  backToSurveyBtn: document.querySelector("#backToSurveyBtn"),
  logoutBtn: document.querySelector("#logoutBtn"),
  startDateFilter: document.querySelector("#startDateFilter"),
  endDateFilter: document.querySelector("#endDateFilter"),
  sectorFilter: document.querySelector("#sectorFilter"),
  ratingFilter: document.querySelector("#ratingFilter"),
  applyFiltersBtn: document.querySelector("#applyFiltersBtn"),
  clearFiltersBtn: document.querySelector("#clearFiltersBtn"),
  adminAlert: document.querySelector("#adminAlert"),
  metricsGrid: document.querySelector("#metricsGrid"),
  sectorAverages: document.querySelector("#sectorAverages"),
  ratingDistribution: document.querySelector("#ratingDistribution"),
  issuesChart: document.querySelector("#issuesChart"),
  issuesSubtitle: document.querySelector("#issuesSubtitle"),
  evaluationsTableBody: document.querySelector("#evaluationsTableBody"),
  emptyTable: document.querySelector("#emptyTable"),
  tableCount: document.querySelector("#tableCount"),
  exportCsvBtn: document.querySelector("#exportCsvBtn"),
  printReportBtn: document.querySelector("#printReportBtn")
};

initialize();

function initialize() {
  renderSurveySections();
  setDefaultDateFilters();
  bindEvents();
  updateConnectionStatus();
  registerServiceWorker();

  onAuthStateChanged(auth, handleAuthStateChanged);
}

function renderSurveySections() {
  elements.surveySections.innerHTML = Object.entries(SECTORS)
    .map(([sectorKey, sector]) => {
      const reasons = sector.reasons
        .map(
          (reason) => `
            <div class="reason-option">
              <input
                id="${sectorKey}-${reason.code}"
                type="checkbox"
                name="${sectorKey}-motivos"
                value="${reason.code}"
              >
              <label for="${sectorKey}-${reason.code}">${reason.label}</label>
            </div>
          `
        )
        .join("");

      const stars = [1, 2, 3, 4, 5]
        .map(
          (rating) => `
            <button
              class="star-btn"
              type="button"
              data-sector="${sectorKey}"
              data-rating="${rating}"
              aria-label="Avaliar ${sector.title} com ${rating} ${rating === 1 ? "estrela" : "estrelas"}"
              aria-pressed="false"
            >★</button>
          `
        )
        .join("");

      return `
        <article class="rating-card" id="card-${sectorKey}" data-sector-card="${sectorKey}">
          <div class="rating-card-head">
            <span class="sector-icon" aria-hidden="true">${sector.icon}</span>
            <div class="sector-title">
              <h2>${sector.title}</h2>
              <p>${sector.subtitle}</p>
            </div>
            <span class="rating-status" id="status-${sectorKey}">Selecione uma nota</span>
          </div>

          <div class="stars" role="group" aria-label="Nota da ${sector.title}">
            ${stars}
          </div>

          <div class="reason-panel" id="reasons-${sectorKey}" hidden>
            <h3>O que poderia ter sido melhor?</h3>
            <p>Marque pelo menos uma opção. Você pode selecionar mais de um motivo.</p>
            <div class="reason-options">${reasons}</div>
            <label class="other-label" for="comment-${sectorKey}">Deseja explicar melhor? (opcional)</label>
            <textarea
              id="comment-${sectorKey}"
              data-comment-sector="${sectorKey}"
              maxlength="500"
              placeholder="Escreva outro motivo ou conte brevemente o que aconteceu..."
            ></textarea>
            <p class="field-error" id="error-${sectorKey}" hidden></p>
          </div>
        </article>
      `;
    })
    .join("");
}

function bindEvents() {
  elements.surveySections.addEventListener("click", handleStarClick);
  elements.surveySections.addEventListener("change", handleReasonChange);
  elements.surveyForm.addEventListener("submit", handleSurveySubmit);

  elements.adminAccessBtn.addEventListener("click", handleAdminAccess);
  elements.closeLoginBtn.addEventListener("click", () => closeDialog(elements.loginDialog));
  elements.togglePasswordBtn.addEventListener("click", togglePasswordVisibility);
  elements.loginForm.addEventListener("submit", handleLogin);
  elements.newSurveyBtn.addEventListener("click", closeSuccessAndReset);

  elements.refreshDataBtn.addEventListener("click", () => loadAdminData(true));
  elements.backToSurveyBtn.addEventListener("click", showSurveyView);
  elements.logoutBtn.addEventListener("click", handleLogout);
  elements.applyFiltersBtn.addEventListener("click", applyFilters);
  elements.clearFiltersBtn.addEventListener("click", clearFilters);
  elements.exportCsvBtn.addEventListener("click", exportCsv);
  elements.printReportBtn.addEventListener("click", () => window.print());

  elements.installBtn.addEventListener("click", installPwa);
  window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  window.addEventListener("appinstalled", () => {
    state.deferredInstallPrompt = null;
    elements.installBtn.hidden = true;
  });

  window.addEventListener("online", updateConnectionStatus);
  window.addEventListener("offline", updateConnectionStatus);

  elements.successDialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeSuccessAndReset();
  });
}

function handleStarClick(event) {
  const starButton = event.target.closest(".star-btn");
  if (!starButton) return;

  const sectorKey = starButton.dataset.sector;
  const rating = Number(starButton.dataset.rating);
  selectRating(sectorKey, rating);
}

function selectRating(sectorKey, rating) {
  state.ratings[sectorKey] = rating;

  const card = document.querySelector(`#card-${sectorKey}`);
  const buttons = card.querySelectorAll(".star-btn");
  const status = document.querySelector(`#status-${sectorKey}`);
  const reasonPanel = document.querySelector(`#reasons-${sectorKey}`);
  const error = document.querySelector(`#error-${sectorKey}`);

  buttons.forEach((button) => {
    const buttonRating = Number(button.dataset.rating);
    const active = buttonRating <= rating;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", buttonRating === rating ? "true" : "false");
  });

  status.textContent = `${rating} ${rating === 1 ? "estrela" : "estrelas"} · ${RATING_LABELS[rating]}`;
  status.classList.add("selected");
  error.hidden = true;

  if (rating <= LOW_RATING_LIMIT) {
    reasonPanel.hidden = false;
  } else {
    reasonPanel.hidden = true;
    clearSectorReasons(sectorKey);
  }

  hideAlert(elements.formAlert);
}

function handleReasonChange(event) {
  if (!event.target.matches('input[type="checkbox"][name$="-motivos"]')) return;
  const sectorKey = event.target.name.replace("-motivos", "");
  document.querySelector(`#error-${sectorKey}`).hidden = true;
  hideAlert(elements.formAlert);
}

function getSelectedReasons(sectorKey) {
  return Array.from(
    document.querySelectorAll(`input[name="${sectorKey}-motivos"]:checked`)
  ).map((input) => input.value);
}

function clearSectorReasons(sectorKey) {
  document
    .querySelectorAll(`input[name="${sectorKey}-motivos"]`)
    .forEach((input) => {
      input.checked = false;
    });

  const comment = document.querySelector(`#comment-${sectorKey}`);
  if (comment) comment.value = "";
}

function validateSurvey() {
  hideAlert(elements.formAlert);
  let firstInvalidElement = null;
  const missingRatings = [];
  const missingReasons = [];

  Object.entries(SECTORS).forEach(([sectorKey, sector]) => {
    const rating = state.ratings[sectorKey];
    const error = document.querySelector(`#error-${sectorKey}`);
    error.hidden = true;

    if (!rating) {
      missingRatings.push(sector.title);
      firstInvalidElement ??= document.querySelector(`#card-${sectorKey}`);
      return;
    }

    if (rating <= LOW_RATING_LIMIT && getSelectedReasons(sectorKey).length === 0) {
      missingReasons.push(sector.title);
      error.textContent = "Marque pelo menos um motivo para esta nota.";
      error.hidden = false;
      firstInvalidElement ??= document.querySelector(`#reasons-${sectorKey}`);
    }
  });

  if (missingRatings.length) {
    showAlert(
      elements.formAlert,
      `Selecione uma nota para: ${missingRatings.join(", ")}.`
    );
  } else if (missingReasons.length) {
    showAlert(
      elements.formAlert,
      `Para notas de 1 a 3 estrelas, marque pelo menos um motivo em: ${missingReasons.join(", ")}.`
    );
  }

  if (firstInvalidElement) {
    firstInvalidElement.scrollIntoView({ behavior: "smooth", block: "center" });
    return false;
  }

  return true;
}

async function handleSurveySubmit(event) {
  event.preventDefault();

  if (!navigator.onLine) {
    showAlert(elements.formAlert, "Sem conexão com a internet. Reconecte e tente novamente.");
    return;
  }

  if (!validateSurvey()) return;

  const lastSubmitAt = Number(localStorage.getItem("upaPesquisa:lastSubmitAt") || 0);
  if (Date.now() - lastSubmitAt < 5000) {
    showAlert(elements.formAlert, "Aguarde alguns segundos antes de enviar outra avaliação.");
    return;
  }

  setButtonLoading(elements.submitSurveyBtn, true);

  try {
    const now = new Date();
    const payload = buildEvaluationPayload(now);
    await addDoc(collection(db, "avaliacoes"), payload);
    localStorage.setItem("upaPesquisa:lastSubmitAt", String(Date.now()));
    showSuccessDialog();
  } catch (error) {
    console.error("Erro ao enviar avaliação:", error);
    showAlert(
      elements.formAlert,
      getFirestoreErrorMessage(error, "Não foi possível enviar a avaliação. Confira as regras do Firestore e tente novamente.")
    );
    elements.formAlert.scrollIntoView({ behavior: "smooth", block: "center" });
  } finally {
    setButtonLoading(elements.submitSurveyBtn, false);
  }
}

function buildEvaluationPayload(now) {
  const sectorPayload = {};

  Object.keys(SECTORS).forEach((sectorKey) => {
    sectorPayload[sectorKey] = {
      nota: state.ratings[sectorKey],
      motivos: state.ratings[sectorKey] <= LOW_RATING_LIMIT ? getSelectedReasons(sectorKey) : [],
      comentario:
        state.ratings[sectorKey] <= LOW_RATING_LIMIT
          ? document.querySelector(`#comment-${sectorKey}`).value.trim().slice(0, 500)
          : ""
    };
  });

  const ratingValues = Object.values(state.ratings);
  const average = ratingValues.reduce((sum, rating) => sum + rating, 0) / ratingValues.length;

  return {
    schemaVersao: 1,
    recepcao: sectorPayload.recepcao,
    triagem: sectorPayload.triagem,
    atendimentoMedico: sectorPayload.atendimentoMedico,
    mediaGeral: Number(average.toFixed(2)),
    temNotaBaixa: ratingValues.some((rating) => rating <= LOW_RATING_LIMIT),
    criadoEm: serverTimestamp(),
    dataHoraLocal: formatLocalDateTimeForStorage(now),
    diaLocal: formatDateInput(now),
    mesLocal: formatDateInput(now).slice(0, 7),
    origem: window.matchMedia("(display-mode: standalone)").matches ? "aplicativo" : "navegador",
    status: "nova",
    versaoApp: APP_VERSION
  };
}

function showSuccessDialog() {
  if (!elements.successDialog.open) elements.successDialog.showModal();

  const progress = elements.successDialog.querySelector(".reset-progress span");
  progress.style.animation = "none";
  void progress.offsetWidth;
  progress.style.animation = "countdown 8s linear forwards";

  window.clearTimeout(state.successTimer);
  state.successTimer = window.setTimeout(closeSuccessAndReset, 8000);
}

function closeSuccessAndReset() {
  window.clearTimeout(state.successTimer);
  closeDialog(elements.successDialog);
  resetSurvey();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function resetSurvey() {
  elements.surveyForm.reset();
  Object.keys(SECTORS).forEach((sectorKey) => {
    state.ratings[sectorKey] = 0;
    const card = document.querySelector(`#card-${sectorKey}`);
    card.querySelectorAll(".star-btn").forEach((button) => {
      button.classList.remove("active");
      button.setAttribute("aria-pressed", "false");
    });
    const status = document.querySelector(`#status-${sectorKey}`);
    status.textContent = "Selecione uma nota";
    status.classList.remove("selected");
    document.querySelector(`#reasons-${sectorKey}`).hidden = true;
    document.querySelector(`#error-${sectorKey}`).hidden = true;
  });
  hideAlert(elements.formAlert);
}

function handleAdminAccess() {
  if (state.adminProfile && auth.currentUser) {
    showAdminView();
    return;
  }

  hideAlert(elements.loginAlert);
  elements.loginForm.reset();
  showDialog(elements.loginDialog);
  window.setTimeout(() => elements.adminEmail.focus(), 50);
}

async function handleLogin(event) {
  event.preventDefault();
  hideAlert(elements.loginAlert);

  const email = elements.adminEmail.value.trim();
  const password = elements.adminPassword.value;

  if (!email || !password) {
    showAlert(elements.loginAlert, "Informe o e-mail e a senha do administrador.");
    return;
  }

  setButtonLoading(elements.loginBtn, true);

  try {
    await signInWithEmailAndPassword(auth, email, password);
    // A autorização administrativa será conferida pelo onAuthStateChanged.
  } catch (error) {
    console.error("Erro no login:", error);
    showAlert(elements.loginAlert, getAuthErrorMessage(error));
    setButtonLoading(elements.loginBtn, false);
  }
}

async function handleAuthStateChanged(user) {
  if (!user) {
    state.adminProfile = null;
    elements.adminAccessBtn.textContent = "Área administrativa";
    setButtonLoading(elements.loginBtn, false);
    return;
  }

  try {
    const profileSnapshot = await getDoc(doc(db, "usuarios", user.uid));
    const profile = profileSnapshot.exists() ? profileSnapshot.data() : null;

    if (!profile || profile.perfil !== "admin" || profile.ativo !== true) {
      await signOut(auth);
      state.adminProfile = null;
      showDialog(elements.loginDialog);
      showAlert(
        elements.loginAlert,
        "Este usuário não possui perfil de administrador ativo. Confira o documento usuarios/UID no Firestore."
      );
      return;
    }

    state.adminProfile = {
      uid: user.uid,
      email: user.email,
      nome: profile.nome || "Administrador"
    };

    elements.adminWelcome.textContent = `Olá, ${state.adminProfile.nome}. Acompanhe os indicadores e os principais pontos de atenção.`;
    elements.adminAccessBtn.textContent = "Abrir painel administrativo";
    closeDialog(elements.loginDialog);
    setButtonLoading(elements.loginBtn, false);
    showAdminView();
    await loadAdminData(false);
  } catch (error) {
    console.error("Erro ao validar administrador:", error);
    await signOut(auth).catch(() => {});
    showDialog(elements.loginDialog);
    showAlert(
      elements.loginAlert,
      getFirestoreErrorMessage(error, "Não foi possível validar o perfil administrativo. Confira as regras do Firestore.")
    );
    setButtonLoading(elements.loginBtn, false);
  }
}

async function handleLogout() {
  try {
    await signOut(auth);
  } finally {
    state.adminProfile = null;
    state.allEvaluations = [];
    state.filteredEvaluations = [];
    showSurveyView();
  }
}

function showAdminView() {
  if (!state.adminProfile) {
    handleAdminAccess();
    return;
  }

  elements.surveyView.hidden = true;
  elements.adminView.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function showSurveyView() {
  elements.adminView.hidden = true;
  elements.surveyView.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function loadAdminData(showFeedback = true) {
  if (!state.adminProfile || state.loadingAdmin) return;

  state.loadingAdmin = true;
  elements.refreshDataBtn.disabled = true;
  elements.refreshDataBtn.textContent = "Atualizando...";
  hideAlert(elements.adminAlert);

  try {
    const evaluationsQuery = query(
      collection(db, "avaliacoes"),
      orderBy("criadoEm", "desc"),
      limit(MAX_ADMIN_RECORDS)
    );
    const snapshot = await getDocs(evaluationsQuery);
    state.allEvaluations = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    applyFilters();

    if (showFeedback) {
      showAlert(
        elements.adminAlert,
        `${state.allEvaluations.length} avaliações carregadas com sucesso.`,
        "success"
      );
      window.setTimeout(() => hideAlert(elements.adminAlert), 2600);
    }
  } catch (error) {
    console.error("Erro ao carregar avaliações:", error);
    showAlert(
      elements.adminAlert,
      getFirestoreErrorMessage(error, "Não foi possível carregar as avaliações. Confira as regras do Firestore.")
    );
    renderDashboard([]);
  } finally {
    state.loadingAdmin = false;
    elements.refreshDataBtn.disabled = false;
    elements.refreshDataBtn.textContent = "Atualizar dados";
  }
}

function setDefaultDateFilters() {
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  elements.startDateFilter.value = formatDateInput(firstDay);
  elements.endDateFilter.value = formatDateInput(today);
}

function clearFilters() {
  setDefaultDateFilters();
  elements.sectorFilter.value = "todos";
  elements.ratingFilter.value = "todas";
  applyFilters();
}

function applyFilters() {
  const startDate = elements.startDateFilter.value;
  const endDate = elements.endDateFilter.value;
  const sector = elements.sectorFilter.value;
  const rating = elements.ratingFilter.value;

  if (startDate && endDate && startDate > endDate) {
    showAlert(elements.adminAlert, "A data inicial não pode ser posterior à data final.");
    return;
  }

  hideAlert(elements.adminAlert);

  state.filteredEvaluations = state.allEvaluations.filter((evaluation) => {
    const localDay = evaluation.diaLocal || formatDateInput(getEvaluationDate(evaluation));

    if (startDate && localDay < startDate) return false;
    if (endDate && localDay > endDate) return false;

    const sectorKeys = sector === "todos" ? Object.keys(SECTORS) : [sector];
    const ratings = sectorKeys.map((key) => Number(evaluation[key]?.nota || 0));

    if (rating === "baixas") return ratings.some((value) => value >= 1 && value <= LOW_RATING_LIMIT);
    if (rating !== "todas") return ratings.some((value) => value === Number(rating));

    return true;
  });

  renderDashboard(state.filteredEvaluations);
}

function renderDashboard(evaluations) {
  renderMetrics(evaluations);
  renderSectorAverages(evaluations);
  renderRatingDistribution(evaluations);
  renderIssuesChart(evaluations);
  renderEvaluationsTable(evaluations);
}

function renderMetrics(evaluations) {
  const total = evaluations.length;
  const overallAverage = average(
    evaluations.flatMap((evaluation) =>
      Object.keys(SECTORS).map((key) => Number(evaluation[key]?.nota || 0))
    )
  );
  const lowCount = evaluations.filter((evaluation) =>
    Object.keys(SECTORS).some((key) => Number(evaluation[key]?.nota || 0) <= LOW_RATING_LIMIT)
  ).length;

  const sectorAverages = Object.fromEntries(
    Object.keys(SECTORS).map((key) => [
      key,
      average(evaluations.map((evaluation) => Number(evaluation[key]?.nota || 0)))
    ])
  );

  const cards = [
    { label: "Avaliações recebidas", value: total, detail: "no período filtrado" },
    { label: "Média geral", value: formatAverage(overallAverage), detail: "de 5 estrelas" },
    { label: "Média da recepção", value: formatAverage(sectorAverages.recepcao), detail: "de 5 estrelas" },
    { label: "Média da triagem", value: formatAverage(sectorAverages.triagem), detail: "de 5 estrelas" },
    { label: "Média do atendimento médico", value: formatAverage(sectorAverages.atendimentoMedico), detail: "de 5 estrelas" },
    {
      label: "Avaliações com atenção",
      value: lowCount,
      detail: total ? `${Math.round((lowCount / total) * 100)}% receberam alguma nota de 1 a 3` : "nenhuma no período",
      attention: true
    }
  ];

  elements.metricsGrid.innerHTML = cards
    .map(
      (card) => `
        <article class="metric-card ${card.attention ? "attention" : ""}">
          <span class="metric-label">${card.label}</span>
          <strong class="metric-value">${card.value}</strong>
          <span class="metric-detail">${card.detail}</span>
        </article>
      `
    )
    .join("");
}

function renderSectorAverages(evaluations) {
  elements.sectorAverages.innerHTML = Object.entries(SECTORS)
    .map(([key, sector]) => {
      const values = evaluations.map((evaluation) => Number(evaluation[key]?.nota || 0));
      const score = average(values);
      const width = score ? Math.max(2, (score / 5) * 100) : 0;

      return `
        <div class="average-row">
          <div class="average-label">
            <strong>${sector.title}</strong>
            <small>${values.filter(Boolean).length} respostas</small>
          </div>
          <div class="bar-track" aria-label="Média ${formatAverage(score)} de 5">
            <div class="bar-fill" style="width: ${width}%"></div>
          </div>
          <div class="average-score">${formatAverage(score)}</div>
        </div>
      `;
    })
    .join("");
}

function renderRatingDistribution(evaluations) {
  const selectedSector = elements.sectorFilter.value;
  const sectorKeys = selectedSector === "todos" ? Object.keys(SECTORS) : [selectedSector];
  const values = evaluations.flatMap((evaluation) =>
    sectorKeys.map((key) => Number(evaluation[key]?.nota || 0)).filter(Boolean)
  );
  const counts = Object.fromEntries([1, 2, 3, 4, 5].map((rating) => [rating, 0]));
  values.forEach((rating) => {
    if (counts[rating] !== undefined) counts[rating] += 1;
  });
  const maxCount = Math.max(...Object.values(counts), 1);

  elements.ratingDistribution.innerHTML = [5, 4, 3, 2, 1]
    .map(
      (rating) => `
        <div class="distribution-row">
          <span class="distribution-stars">${rating} ★</span>
          <div class="bar-track">
            <div class="bar-fill" style="width: ${(counts[rating] / maxCount) * 100}%"></div>
          </div>
          <span class="distribution-count">${counts[rating]}</span>
        </div>
      `
    )
    .join("");
}

function renderIssuesChart(evaluations) {
  const selectedSector = elements.sectorFilter.value;
  const sectorKeys = selectedSector === "todos" ? Object.keys(SECTORS) : [selectedSector];

  elements.issuesSubtitle.textContent =
    selectedSector === "todos"
      ? "Considerando notas de 1 a 3 estrelas em todos os setores"
      : `Considerando notas de 1 a 3 estrelas em ${SECTORS[selectedSector].title}`;

  elements.issuesChart.innerHTML = sectorKeys
    .map((sectorKey) => {
      const sector = SECTORS[sectorKey];
      const lowEvaluations = evaluations.filter(
        (evaluation) => Number(evaluation[sectorKey]?.nota || 0) <= LOW_RATING_LIMIT
      );
      const counts = Object.fromEntries(sector.reasons.map((reason) => [reason.code, 0]));

      lowEvaluations.forEach((evaluation) => {
        const reasons = Array.isArray(evaluation[sectorKey]?.motivos)
          ? evaluation[sectorKey].motivos
          : [];
        reasons.forEach((reasonCode) => {
          if (counts[reasonCode] !== undefined) counts[reasonCode] += 1;
        });
      });

      const maxCount = Math.max(...Object.values(counts), 1);
      const hasAnyIssue = Object.values(counts).some((count) => count > 0);

      const items = hasAnyIssue
        ? sector.reasons
            .map((reason) => {
              const count = counts[reason.code];
              const percentage = lowEvaluations.length
                ? Math.round((count / lowEvaluations.length) * 100)
                : 0;
              return `
                <div class="issue-item">
                  <div class="issue-item-head">
                    <span>${reason.label}</span>
                    <strong>${count} · ${percentage}%</strong>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" style="width: ${(count / maxCount) * 100}%"></div>
                  </div>
                </div>
              `;
            })
            .join("")
        : '<p class="issue-empty">Nenhum motivo foi registrado neste setor para o período selecionado.</p>';

      return `
        <article class="issue-column">
          <h3>${sector.icon} ${sector.title}</h3>
          <div class="issue-list">${items}</div>
        </article>
      `;
    })
    .join("");
}

function renderEvaluationsTable(evaluations) {
  const tableEvaluations = evaluations.slice(0, TABLE_RECORD_LIMIT);
  elements.tableCount.textContent = `${evaluations.length} ${evaluations.length === 1 ? "avaliação" : "avaliações"}`;
  elements.emptyTable.hidden = evaluations.length !== 0;
  elements.evaluationsTableBody.innerHTML = tableEvaluations
    .map((evaluation) => {
      const reception = Number(evaluation.recepcao?.nota || 0);
      const triage = Number(evaluation.triagem?.nota || 0);
      const medical = Number(evaluation.atendimentoMedico?.nota || 0);
      const calculatedAverage = average([reception, triage, medical]);

      return `
        <tr>
          <td>${escapeHtml(formatDisplayDate(getEvaluationDate(evaluation)))}</td>
          <td>${ratingBadge(reception)}</td>
          <td>${ratingBadge(triage)}</td>
          <td>${ratingBadge(medical)}</td>
          <td><strong>${formatAverage(Number(evaluation.mediaGeral) || calculatedAverage)}</strong></td>
          <td class="reasons-cell">${formatEvaluationReasons(evaluation)}</td>
        </tr>
      `;
    })
    .join("");
}

function ratingBadge(rating) {
  if (!rating) return "—";
  return `<span class="note-badge ${rating <= LOW_RATING_LIMIT ? "low" : ""}">${rating} ★</span>`;
}

function formatEvaluationReasons(evaluation) {
  const lines = [];

  Object.entries(SECTORS).forEach(([sectorKey, sector]) => {
    const sectorData = evaluation[sectorKey] || {};
    const reasons = Array.isArray(sectorData.motivos) ? sectorData.motivos : [];
    const labels = reasons
      .map((code) => sector.reasons.find((reason) => reason.code === code)?.label || code)
      .map(escapeHtml);
    const comment = String(sectorData.comentario || "").trim();

    if (labels.length || comment) {
      const reasonText = labels.length ? labels.join(", ") : "Outro relato";
      const commentText = comment
        ? `<br><span class="comment-text">“${escapeHtml(comment)}”</span>`
        : "";
      lines.push(
        `<div class="reason-line"><strong>${sector.shortTitle}:</strong> ${reasonText}${commentText}</div>`
      );
    }
  });

  return lines.length ? lines.join("") : '<span class="comment-text">Sem motivos adicionais.</span>';
}

function exportCsv() {
  if (!state.filteredEvaluations.length) {
    showAlert(elements.adminAlert, "Não há avaliações para exportar com os filtros atuais.");
    return;
  }

  const header = [
    "Data e hora",
    "Nota recepção",
    "Motivos recepção",
    "Comentário recepção",
    "Nota triagem",
    "Motivos triagem",
    "Comentário triagem",
    "Nota atendimento médico",
    "Motivos atendimento médico",
    "Comentário atendimento médico",
    "Média geral"
  ];

  const rows = state.filteredEvaluations.map((evaluation) => [
    formatDisplayDate(getEvaluationDate(evaluation)),
    evaluation.recepcao?.nota || "",
    getReasonLabels("recepcao", evaluation.recepcao?.motivos).join(" | "),
    evaluation.recepcao?.comentario || "",
    evaluation.triagem?.nota || "",
    getReasonLabels("triagem", evaluation.triagem?.motivos).join(" | "),
    evaluation.triagem?.comentario || "",
    evaluation.atendimentoMedico?.nota || "",
    getReasonLabels("atendimentoMedico", evaluation.atendimentoMedico?.motivos).join(" | "),
    evaluation.atendimentoMedico?.comentario || "",
    evaluation.mediaGeral || average([
      Number(evaluation.recepcao?.nota || 0),
      Number(evaluation.triagem?.nota || 0),
      Number(evaluation.atendimentoMedico?.nota || 0)
    ])
  ]);

  const csv = [header, ...rows]
    .map((row) => row.map(csvEscape).join(";"))
    .join("\r\n");
  const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `relatorio-satisfacao-upa-${formatDateInput(new Date())}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function getReasonLabels(sectorKey, reasonCodes) {
  if (!Array.isArray(reasonCodes)) return [];
  return reasonCodes.map(
    (code) => SECTORS[sectorKey].reasons.find((reason) => reason.code === code)?.label || code
  );
}

function csvEscape(value) {
  const text = String(value ?? "").replace(/\r?\n/g, " ");
  return `"${text.replace(/"/g, '""')}"`;
}

function getEvaluationDate(evaluation) {
  if (evaluation.criadoEm && typeof evaluation.criadoEm.toDate === "function") {
    return evaluation.criadoEm.toDate();
  }

  if (evaluation.dataHoraLocal) {
    const parsed = new Date(evaluation.dataHoraLocal);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  return new Date();
}

function average(values) {
  const valid = values.filter((value) => Number.isFinite(value) && value > 0);
  if (!valid.length) return 0;
  return valid.reduce((sum, value) => sum + value, 0) / valid.length;
}

function formatAverage(value) {
  return value ? value.toFixed(1).replace(".", ",") : "—";
}

function formatDisplayDate(date) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(date);
}

function formatDateInput(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatLocalDateTimeForStorage(date) {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const offsetHours = String(Math.floor(Math.abs(offsetMinutes) / 60)).padStart(2, "0");
  const offsetRemainder = String(Math.abs(offsetMinutes) % 60).padStart(2, "0");
  const localIso = `${formatDateInput(date)}T${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes()
  ).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}`;
  return `${localIso}${sign}${offsetHours}:${offsetRemainder}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setButtonLoading(button, loading) {
  button.disabled = loading;
  button.classList.toggle("loading", loading);
}

function showAlert(element, message, type = "error") {
  element.textContent = message;
  element.classList.toggle("success", type === "success");
  element.hidden = false;
}

function hideAlert(element) {
  element.hidden = true;
  element.textContent = "";
  element.classList.remove("success");
}

function showDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

function closeDialog(dialog) {
  if (dialog.open) dialog.close();
}

function togglePasswordVisibility() {
  const showing = elements.adminPassword.type === "text";
  elements.adminPassword.type = showing ? "password" : "text";
  elements.togglePasswordBtn.textContent = showing ? "Mostrar" : "Ocultar";
}

function getAuthErrorMessage(error) {
  const messages = {
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/invalid-email": "Informe um endereço de e-mail válido.",
    "auth/user-disabled": "Este usuário foi desativado no Firebase Authentication.",
    "auth/too-many-requests": "Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.",
    "auth/network-request-failed": "Falha de conexão. Confira a internet e tente novamente."
  };

  return messages[error?.code] || "Não foi possível entrar. Confira o e-mail e a senha.";
}

function getFirestoreErrorMessage(error, fallback) {
  const messages = {
    "permission-denied": "Permissão negada pelo Firestore. Publique o arquivo firestore.rules fornecido.",
    unavailable: "O Firebase está temporariamente indisponível. Tente novamente.",
    "failed-precondition": "O Firestore ainda não está pronto ou precisa de uma configuração adicional.",
    "resource-exhausted": "O limite temporário do Firebase foi atingido. Tente novamente mais tarde."
  };

  return messages[error?.code] || fallback;
}

function updateConnectionStatus() {
  elements.offlineBanner.hidden = navigator.onLine;
}

function handleBeforeInstallPrompt(event) {
  event.preventDefault();
  state.deferredInstallPrompt = event;
  elements.installBtn.hidden = false;
}

async function installPwa() {
  if (!state.deferredInstallPrompt) return;
  state.deferredInstallPrompt.prompt();
  await state.deferredInstallPrompt.userChoice;
  state.deferredInstallPrompt = null;
  elements.installBtn.hidden = true;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;

  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register(`sw.js?v=${APP_VERSION}`);
      window.setInterval(() => registration.update(), 60 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") registration.update();
      });
    } catch (error) {
      console.warn("Não foi possível registrar o service worker:", error);
    }
  });
}
