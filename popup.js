const statusEl = document.getElementById("status");
const openBtn = document.getElementById("openBtn");
const scanNetBtn = document.getElementById("scanNetBtn");
const scanDomBtn = document.getElementById("scanDomBtn");
const togglePasteBtn = document.getElementById("togglePasteBtn");
const pasteBox = document.getElementById("pasteBox");
const jsonInput = document.getElementById("jsonInput");
const submitJsonBtn = document.getElementById("submitJsonBtn");

// Elements chuyển đổi giữa màn hình chính & Cài đặt AI
const mainView = document.getElementById("mainView");
const aiSettingsView = document.getElementById("aiSettingsView");
const toggleSettingsViewBtn = document.getElementById("toggleSettingsViewBtn");
const openAiSettingsInlineBtn = document.getElementById("openAiSettingsInlineBtn");
const backToMainBtn = document.getElementById("backToMainBtn");

// Elements Hỏi AI nhanh trên màn hình chính
const aiConfigSummary = document.getElementById("aiConfigSummary");
const askAiBtn = document.getElementById("askAiBtn");
const aiJobStatus = document.getElementById("aiJobStatus");

// Elements Cài đặt AI Gateway
const aiProviderSelect = document.getElementById("aiProviderSelect");
const aiAuthBearerBtn = document.getElementById("aiAuthBearerBtn");
const aiAuthApiKeyBtn = document.getElementById("aiAuthApiKeyBtn");
const aiBaseUrlInput = document.getElementById("aiBaseUrlInput");
const aiApiKeyInput = document.getElementById("aiApiKeyInput");
const toggleApiKeyBtn = document.getElementById("toggleApiKeyBtn");
const loadModelsBtn = document.getElementById("loadModelsBtn");
const aiModelSelect = document.getElementById("aiModelSelect");
const aiManualModelInput = document.getElementById("aiManualModelInput");
const aiSettingsFeedback = document.getElementById("aiSettingsFeedback");
const testAiConfigBtn = document.getElementById("testAiConfigBtn");
const saveAiConfigBtn = document.getElementById("saveAiConfigBtn");

// Elements chọn request & phương án lấy đề
const requestSection = document.getElementById("requestSection");
const modeAutoBtn = document.getElementById("modeAutoBtn");
const modeManualBtn = document.getElementById("modeManualBtn");
const autoModeBox = document.getElementById("autoModeBox");
const manualModeBox = document.getElementById("manualModeBox");
const autoActiveBadge = document.getElementById("autoActiveBadge");
const requestSelect = document.getElementById("requestSelect");
const selectedReqInfo = document.getElementById("selectedReqInfo");
const savePrefBtn = document.getElementById("savePrefBtn");
const saveStatus = document.getElementById("saveStatus");

// Elements nạp kết quả AI & Điền bài thi tự động
const toggleAiBoxBtn = document.getElementById("toggleAiBoxBtn");
const toggleAiIcon = document.getElementById("toggleAiIcon");
const aiInputContainer = document.getElementById("aiInputContainer");
const aiJsonTextarea = document.getElementById("aiJsonTextarea");
const loadAiBtn = document.getElementById("loadAiBtn");
const pasteClipboardBtn = document.getElementById("pasteClipboardBtn");
const aiPreviewBox = document.getElementById("aiPreviewBox");
const aiAnswerBadge = document.getElementById("aiAnswerBadge");
const clearAiBtn = document.getElementById("clearAiBtn");
const aiAnswerList = document.getElementById("aiAnswerList");
const applyAnswersBtn = document.getElementById("applyAnswersBtn");
const applyModeBox = document.getElementById("applyModeBox");
const applyDefaultBtn = document.getElementById("applyDefaultBtn");
const applyV1Btn = document.getElementById("applyV1Btn");
const autoApplyAiToggle = document.getElementById("autoApplyAiToggle");

const AI_CONFIG_KEY = "sah_ai_config";
const AI_JOB_KEY = "sah_ai_job";

const AI_PROVIDER_DEFAULTS = {
    openai: {
        label: "OpenAI",
        baseUrl: "https://api.openai.com/v1",
        authType: "bearer",
        placeholderModel: "vd: gpt-4o-mini, gpt-4.1"
    },
    anthropic: {
        label: "Anthropic",
        baseUrl: "https://api.anthropic.com/v1",
        authType: "api-key",
        placeholderModel: "vd: claude-sonnet-4-5, claude-3-5-sonnet-latest"
    },
    deepseek: {
        label: "DeepSeek",
        baseUrl: "https://api.deepseek.com/v1",
        authType: "bearer",
        placeholderModel: "vd: deepseek-chat, deepseek-reasoner"
    },
    minimax: {
        label: "MiniMax",
        baseUrl: "https://api.minimax.io/v1",
        authType: "bearer",
        placeholderModel: "vd: MiniMax-M1, MiniMax-Text-01"
    }
};

let CURRENT_REQUESTS = [];
let CURRENT_MODE = "auto";
let CURRENT_SELECTED_ID = null;
let CURRENT_AI_ANSWERS = null;

let CURRENT_AI_CONFIG = null;
let FORM_AUTH_TYPE = "bearer";
let LOADED_MODELS = [];
let LAST_TEST_OK_AT = null;
let IS_SETTINGS_OPEN = false;

async function getActiveTab() {
    const tabs = await chrome.tabs.query({
        active: true,
        currentWindow: true
    });
    return tabs[0];
}

async function sendToPage(message) {
    const tab = await getActiveTab();
    if (!tab || !tab.id) {
        throw new Error("Không tìm thấy tab hiện tại.");
    }
    return chrome.tabs.sendMessage(tab.id, message);
}

function sendToBackground(message) {
    return new Promise((resolve, reject) => {
        try {
            chrome.runtime.sendMessage(message, response => {
                if (chrome.runtime.lastError) {
                    reject(new Error(chrome.runtime.lastError.message));
                    return;
                }
                resolve(response);
            });
        } catch (err) {
            reject(err);
        }
    });
}

function escapeHtml(text) {
    return String(text ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
}

/* ===================================================
   CHUYỂN ĐỔI MÀN HÌNH CHÍNH / CÀI ĐẶT AI GATEWAY
   =================================================== */
function setSettingsViewOpen(open) {
    IS_SETTINGS_OPEN = Boolean(open);
    if (mainView) mainView.style.display = IS_SETTINGS_OPEN ? "none" : "block";
    if (aiSettingsView) aiSettingsView.style.display = IS_SETTINGS_OPEN ? "block" : "none";
    if (toggleSettingsViewBtn) {
        toggleSettingsViewBtn.classList.toggle("active", IS_SETTINGS_OPEN);
    }
}

if (toggleSettingsViewBtn) {
    toggleSettingsViewBtn.addEventListener("click", () => {
        setSettingsViewOpen(!IS_SETTINGS_OPEN);
    });
}

if (openAiSettingsInlineBtn) {
    openAiSettingsInlineBtn.addEventListener("click", () => {
        setSettingsViewOpen(true);
    });
}

if (backToMainBtn) {
    backToMainBtn.addEventListener("click", () => {
        setSettingsViewOpen(false);
    });
}

/* ===================================================
   CÀI ĐẶT AI GATEWAY (PROVIDER, AUTH, MODEL, TEST, SAVE)
   =================================================== */
function setAuthTypeUI(authType) {
    FORM_AUTH_TYPE = authType === "api-key" ? "api-key" : "bearer";
    if (aiAuthBearerBtn) {
        aiAuthBearerBtn.classList.toggle("active", FORM_AUTH_TYPE === "bearer");
    }
    if (aiAuthApiKeyBtn) {
        aiAuthApiKeyBtn.classList.toggle("active", FORM_AUTH_TYPE === "api-key");
    }
}

function showSettingsFeedback(type, htmlMessage) {
    if (!aiSettingsFeedback) return;
    aiSettingsFeedback.style.display = "block";
    aiSettingsFeedback.className = `settings-feedback is-${type}`;
    aiSettingsFeedback.innerHTML = htmlMessage;
}

function hideSettingsFeedback() {
    if (!aiSettingsFeedback) return;
    aiSettingsFeedback.style.display = "none";
    aiSettingsFeedback.textContent = "";
}

function renderModelOptions(models, selectedModel = "") {
    if (!aiModelSelect) return;
    LOADED_MODELS = Array.isArray(models) ? models : [];

    if (!LOADED_MODELS.length) {
        aiModelSelect.innerHTML = `<option value="">-- Bấm Load Model hoặc nhập mã bên dưới --</option>`;
        return;
    }

    const opts = [`<option value="">-- Chọn model (${LOADED_MODELS.length} model) --</option>`];
    for (const m of LOADED_MODELS) {
        const isSel = selectedModel && m === selectedModel ? "selected" : "";
        opts.push(`<option value="${escapeHtml(m)}" ${isSel}>${escapeHtml(m)}</option>`);
    }
    aiModelSelect.innerHTML = opts.join("");
}

function getFormAiConfig() {
    const provider = aiProviderSelect ? aiProviderSelect.value : "openai";
    const baseUrl = aiBaseUrlInput ? aiBaseUrlInput.value.trim() : "";
    const apiKey = aiApiKeyInput ? aiApiKeyInput.value.trim() : "";
    const manualModel = aiManualModelInput ? aiManualModelInput.value.trim() : "";
    const selectModel = aiModelSelect ? aiModelSelect.value.trim() : "";
    const model = manualModel || selectModel;

    return {
        provider,
        authType: FORM_AUTH_TYPE,
        baseUrl,
        apiKey,
        model,
        loadedModels: LOADED_MODELS,
        testedAt: LAST_TEST_OK_AT,
        updatedAt: Date.now()
    };
}

function renderAiConfigSummary(config) {
    if (!aiConfigSummary) return;

    const isReady = Boolean(config && config.baseUrl && config.apiKey && config.model);
    if (!isReady) {
        aiConfigSummary.className = "ai-config-summary is-empty";
        aiConfigSummary.innerHTML = `
            <i class="fa-solid fa-circle-info"></i>
            <span>Chưa cấu hình AI Gateway. Bấm <strong>Cài đặt AI</strong> để nhập Base URL, API Key &amp; Model.</span>
        `;
        return;
    }

    const preset = AI_PROVIDER_DEFAULTS[config.provider] || AI_PROVIDER_DEFAULTS.openai;
    const authLabel = config.authType === "api-key" ? "API-Key" : "Bearer";
    aiConfigSummary.className = "ai-config-summary";
    aiConfigSummary.innerHTML = `
        <i class="fa-solid fa-circle-check"></i>
        <span>
            <strong>${escapeHtml(preset.label)}</strong> •
            <code>${escapeHtml(config.model)}</code>
            <small style="opacity:.85">(${escapeHtml(authLabel)})</small>
        </span>
    `;
}

function applyConfigToForm(config) {
    const provider = config?.provider && AI_PROVIDER_DEFAULTS[config.provider]
        ? config.provider
        : "openai";
    const preset = AI_PROVIDER_DEFAULTS[provider];

    if (aiProviderSelect) aiProviderSelect.value = provider;
    setAuthTypeUI(config?.authType || preset.authType);

    if (aiBaseUrlInput) {
        aiBaseUrlInput.value = config?.baseUrl || preset.baseUrl;
        aiBaseUrlInput.placeholder = preset.baseUrl;
    }
    if (aiApiKeyInput) {
        aiApiKeyInput.value = config?.apiKey || "";
    }
    if (aiManualModelInput) {
        aiManualModelInput.value = config?.model || "";
        aiManualModelInput.placeholder = preset.placeholderModel;
    }

    renderModelOptions(config?.loadedModels || [], config?.model || "");
    LAST_TEST_OK_AT = config?.testedAt || null;
}

if (aiProviderSelect) {
    aiProviderSelect.addEventListener("change", () => {
        const provider = aiProviderSelect.value;
        const preset = AI_PROVIDER_DEFAULTS[provider] || AI_PROVIDER_DEFAULTS.openai;

        const currentUrl = (aiBaseUrlInput?.value || "").trim();
        const defaultUrls = Object.values(AI_PROVIDER_DEFAULTS).map(p => p.baseUrl);
        if (!currentUrl || defaultUrls.includes(currentUrl)) {
            if (aiBaseUrlInput) aiBaseUrlInput.value = preset.baseUrl;
        }
        if (aiBaseUrlInput) aiBaseUrlInput.placeholder = preset.baseUrl;
        if (aiManualModelInput) aiManualModelInput.placeholder = preset.placeholderModel;

        setAuthTypeUI(preset.authType);
        hideSettingsFeedback();
    });
}

if (aiAuthBearerBtn) {
    aiAuthBearerBtn.addEventListener("click", () => setAuthTypeUI("bearer"));
}

if (aiAuthApiKeyBtn) {
    aiAuthApiKeyBtn.addEventListener("click", () => setAuthTypeUI("api-key"));
}

if (toggleApiKeyBtn && aiApiKeyInput) {
    toggleApiKeyBtn.addEventListener("click", () => {
        const isPassword = aiApiKeyInput.type === "password";
        aiApiKeyInput.type = isPassword ? "text" : "password";
        const icon = toggleApiKeyBtn.querySelector("i");
        if (icon) {
            icon.className = isPassword ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
        }
    });
}

if (aiModelSelect && aiManualModelInput) {
    aiModelSelect.addEventListener("change", () => {
        if (aiModelSelect.value) {
            aiManualModelInput.value = aiModelSelect.value;
        }
    });

    aiManualModelInput.addEventListener("input", () => {
        const val = aiManualModelInput.value.trim();
        if (LOADED_MODELS.includes(val)) {
            aiModelSelect.value = val;
        } else {
            aiModelSelect.value = "";
        }
    });
}

// Load danh sách model từ Gateway
if (loadModelsBtn) {
    loadModelsBtn.addEventListener("click", async () => {
        const cfg = getFormAiConfig();
        if (!cfg.baseUrl) {
            showSettingsFeedback("error", `<i class="fa-solid fa-circle-xmark"></i> Vui lòng nhập <strong>Base URL</strong> trước.`);
            return;
        }
        if (!cfg.apiKey) {
            showSettingsFeedback("error", `<i class="fa-solid fa-circle-xmark"></i> Vui lòng nhập <strong>API Key</strong> trước.`);
            return;
        }

        loadModelsBtn.disabled = true;
        loadModelsBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang tải...`;
        showSettingsFeedback("info", `<i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách model từ Gateway...`);

        try {
            const res = await sendToBackground({
                type: "SAH_AI_LOAD_MODELS",
                config: cfg
            });

            if (!res || !res.ok) {
                throw new Error(res?.message || "Không thể tải danh sách model.");
            }

            const preferredModel = cfg.model || res.models[0] || "";
            renderModelOptions(res.models, preferredModel);
            if (!cfg.model && preferredModel && aiManualModelInput) {
                aiManualModelInput.value = preferredModel;
            }

            showSettingsFeedback(
                "success",
                `<i class="fa-solid fa-circle-check"></i> Đã tải thành công <strong>${res.models.length} model</strong>.`
            );
        } catch (err) {
            showSettingsFeedback(
                "error",
                `<i class="fa-solid fa-circle-xmark"></i> Lỗi Load Model: ${escapeHtml(err.message)}<br><small>Bạn vẫn có thể nhập mã model thủ công ở ô bên dưới.</small>`
            );
        } finally {
            loadModelsBtn.disabled = false;
            loadModelsBtn.innerHTML = `<i class="fa-solid fa-rotate"></i> Load Model`;
        }
    });
}

// Test thử kết nối Gateway
if (testAiConfigBtn) {
    testAiConfigBtn.addEventListener("click", async () => {
        const cfg = getFormAiConfig();
        if (!cfg.baseUrl || !cfg.apiKey || !cfg.model) {
            showSettingsFeedback(
                "error",
                `<i class="fa-solid fa-circle-xmark"></i> Vui lòng điền đủ <strong>Base URL</strong>, <strong>API Key</strong> và <strong>Mã Model</strong> trước khi test.`
            );
            return;
        }

        testAiConfigBtn.disabled = true;
        testAiConfigBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang test...`;
        showSettingsFeedback("info", `<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi yêu cầu kiểm tra kết nối tới <strong>${escapeHtml(cfg.model)}</strong>...`);

        try {
            const res = await sendToBackground({
                type: "SAH_AI_TEST_CONFIG",
                config: cfg
            });

            if (!res || !res.ok) {
                throw new Error(res?.message || "Kết nối thất bại.");
            }

            LAST_TEST_OK_AT = Date.now();
            showSettingsFeedback(
                "success",
                `<i class="fa-solid fa-circle-check"></i> <strong>Test thành công!</strong> (${res.latencyMs}ms)<br>` +
                `Model: <strong>${escapeHtml(res.model || cfg.model)}</strong> • Phản hồi: <em>${escapeHtml(res.reply || "OK")}</em><br>` +
                `<small>Bấm <strong>Lưu cài đặt</strong> để dùng cho các lần sau.</small>`
            );
        } catch (err) {
            LAST_TEST_OK_AT = null;
            showSettingsFeedback(
                "error",
                `<i class="fa-solid fa-circle-xmark"></i> <strong>Test thất bại:</strong> ${escapeHtml(err.message)}`
            );
        } finally {
            testAiConfigBtn.disabled = false;
            testAiConfigBtn.innerHTML = `<i class="fa-solid fa-vial"></i> Test thử`;
        }
    });
}

// Lưu cài đặt AI Gateway vào chrome.storage.local
if (saveAiConfigBtn) {
    saveAiConfigBtn.addEventListener("click", async () => {
        const cfg = getFormAiConfig();
        if (!cfg.baseUrl || !cfg.apiKey || !cfg.model) {
            showSettingsFeedback(
                "error",
                `<i class="fa-solid fa-circle-xmark"></i> Cần nhập đủ <strong>Base URL</strong>, <strong>API Key</strong> và <strong>Mã Model</strong> để lưu.`
            );
            return;
        }

        try {
            await chrome.storage.local.set({ [AI_CONFIG_KEY]: cfg });
            CURRENT_AI_CONFIG = cfg;
            renderAiConfigSummary(cfg);
            showSettingsFeedback(
                "success",
                `<i class="fa-solid fa-check"></i> <strong>Đã lưu cấu hình AI!</strong> Quay lại màn hình chính và bấm <strong>Hỏi AI</strong> để sử dụng ngay.`
            );
        } catch (err) {
            showSettingsFeedback(
                "error",
                `<i class="fa-solid fa-circle-xmark"></i> Không thể lưu cấu hình: ${escapeHtml(err.message)}`
            );
        }
    });
}

/* ===================================================
   HỎI AI TRỰC TIẾP & TỰ ĐỘNG NẠP ĐÁP ÁN
   =================================================== */
function renderAiJobStatus(job) {
    if (!aiJobStatus || !job || job.status === "idle") {
        if (aiJobStatus) aiJobStatus.style.display = "none";
        if (askAiBtn) {
            askAiBtn.disabled = false;
            askAiBtn.innerHTML = `<i class="fa-solid fa-play"></i> Bắt đầu — Hỏi AI & Tự nạp đáp án`;
        }
        return;
    }

    aiJobStatus.style.display = "block";

    if (job.status === "running") {
        aiJobStatus.className = "ai-job-status is-running";
        aiJobStatus.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${escapeHtml(job.message || "Đang hỏi AI...")}<br><small>Bạn có thể đóng popup, tiến trình vẫn chạy ngầm và tự nạp đáp án.</small>`;
        if (askAiBtn) {
            askAiBtn.disabled = true;
            askAiBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang hỏi AI...`;
        }
        return;
    }

    if (askAiBtn) {
        askAiBtn.disabled = false;
        askAiBtn.innerHTML = `<i class="fa-solid fa-play"></i> Bắt đầu — Hỏi AI & Tự nạp đáp án`;
    }

    if (job.status === "done") {
        aiJobStatus.className = "ai-job-status is-done";
        aiJobStatus.innerHTML = `<i class="fa-solid fa-circle-check"></i> ${escapeHtml(job.message || "AI đã hoàn thành và tự nạp đáp án.")}`;
    } else if (job.status === "error") {
        aiJobStatus.className = "ai-job-status is-error";
        aiJobStatus.innerHTML = `<i class="fa-solid fa-circle-xmark"></i> ${escapeHtml(job.error || job.message || "Lỗi khi gọi AI.")}`;
    }
}

if (askAiBtn) {
    askAiBtn.addEventListener("click", async () => {
        if (!CURRENT_AI_CONFIG || !CURRENT_AI_CONFIG.baseUrl || !CURRENT_AI_CONFIG.apiKey || !CURRENT_AI_CONFIG.model) {
            setSettingsViewOpen(true);
            showSettingsFeedback(
                "info",
                `<i class="fa-solid fa-circle-info"></i> Hãy nhập cấu hình Gateway AI, bấm <strong>Test thử</strong> rồi <strong>Lưu cài đặt</strong> trước khi Hỏi AI.`
            );
            return;
        }

        askAiBtn.disabled = true;
        askAiBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang lấy đề bài...`;
        if (aiJobStatus) {
            aiJobStatus.style.display = "block";
            aiJobStatus.className = "ai-job-status is-running";
            aiJobStatus.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang trích xuất câu hỏi từ trang...`;
        }

        try {
            const tab = await getActiveTab();
            if (!tab || !tab.id) {
                throw new Error("Không tìm thấy tab bài tập hiện tại.");
            }

            const viewerData = await sendToPage({
                type: "SAH_GET_VIEWER_DATA",
                requestId: CURRENT_MODE === "manual" ? CURRENT_SELECTED_ID : null
            });

            if (!viewerData || !viewerData.ok || !viewerData.prompt) {
                throw new Error(
                    viewerData?.message ||
                    "Chưa lấy được câu hỏi trên trang. Hãy bấm Quét Network hoặc Quét DOM trước."
                );
            }

            const qCount = viewerData.count || viewerData.data?.questions?.length || 0;
            const autoApply = autoApplyAiToggle ? autoApplyAiToggle.checked : true;

            renderAiJobStatus({
                status: "running",
                message: `Đang gửi ${qCount} câu hỏi tới ${CURRENT_AI_CONFIG.model}...`
            });

            const solveRes = await sendToBackground({
                type: "SAH_AI_SOLVE",
                tabId: tab.id,
                prompt: viewerData.prompt,
                questionCount: qCount,
                autoApply
            });

            if (!solveRes || !solveRes.ok) {
                throw new Error(solveRes?.message || "Gọi AI thất bại.");
            }

            if (Array.isArray(solveRes.answers) && solveRes.answers.length) {
                renderAiAnswerPreview(solveRes.answers);
                if (aiJsonTextarea) {
                    aiJsonTextarea.value = JSON.stringify({ answers: solveRes.answers }, null, 2);
                }
            }

            renderAiJobStatus(solveRes.job || {
                status: "done",
                message: `AI đã trả về ${solveRes.answerCount || 0} đáp án và tự nạp thành công!`
            });

            statusEl.innerHTML =
                `<i class="fa-solid fa-circle-check" style="color:#059669"></i> ` +
                `AI đã giải xong <strong>${solveRes.answerCount || 0} câu</strong>` +
                (autoApply ? ` và áp dụng <strong>${solveRes.appliedCount || 0} câu</strong>.` : ` (đã nạp sẵn).`);
        } catch (err) {
            renderAiJobStatus({
                status: "error",
                error: err.message || "Không thể gọi AI."
            });
        }
    });
}

/* ===================================================
   REQUEST LIST & PASSIVE STATUS
   =================================================== */
function renderRequestsUI(data) {
    if (!data) return;

    CURRENT_REQUESTS = data.requests || [];
    CURRENT_MODE = data.mode || "auto";
    CURRENT_SELECTED_ID = data.selectedId || (CURRENT_REQUESTS[0]?.id || null);

    if (CURRENT_REQUESTS.length === 0) {
        requestSection.style.display = "none";
        return;
    }

    requestSection.style.display = "block";

    if (CURRENT_MODE === "auto") {
        modeAutoBtn.classList.add("active");
        modeManualBtn.classList.remove("active");
        autoModeBox.style.display = "block";
        manualModeBox.style.display = "none";

        const activeReq = CURRENT_REQUESTS.find(r => r.id === CURRENT_SELECTED_ID) || CURRENT_REQUESTS[0];
        if (activeReq) {
            autoActiveBadge.innerHTML = `Đang chọn: <strong>[${activeReq.questionCount} câu]</strong> ${escapeHtml(activeReq.cleanPath || activeReq.title)}`;
        } else {
            autoActiveBadge.textContent = "Chưa có request phù hợp";
        }
    } else {
        modeManualBtn.classList.add("active");
        modeAutoBtn.classList.remove("active");
        autoModeBox.style.display = "none";
        manualModeBox.style.display = "block";

        requestSelect.innerHTML = CURRENT_REQUESTS.map(r => {
            const isSel = r.id === CURRENT_SELECTED_ID ? "selected" : "";
            const timeStr = r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : "";
            const label = `[${r.questionCount} câu] ${r.method} ${r.cleanPath || r.title} (${timeStr})`;
            return `<option value="${escapeHtml(r.id)}" ${isSel}>${escapeHtml(label)}</option>`;
        }).join("");

        updateSelectedReqInfo();
    }
}

function updateSelectedReqInfo() {
    const selectedId = requestSelect.value || CURRENT_SELECTED_ID;
    const req = CURRENT_REQUESTS.find(r => r.id === selectedId);
    if (req) {
        const timeStr = req.timestamp ? new Date(req.timestamp).toLocaleTimeString() : "";
        selectedReqInfo.innerHTML = `
            <strong>Phương thức:</strong> ${escapeHtml(req.method)} •
            <strong>Số câu:</strong> <span style="color:#059669;font-weight:700">${req.questionCount} câu</span> •
            <strong>Bắt lúc:</strong> ${timeStr}<br>
            <span style="color:#64748b;font-size:10px;word-break:break-all">${escapeHtml(req.url || "")}</span>
        `;
    } else {
        selectedReqInfo.textContent = "";
    }
}

// Kiểm tra thụ động trong bộ nhớ
async function checkPassiveStatus() {
    try {
        const response = await sendToPage({
            type: "SAH_CHECK_STATUS"
        });

        if (!response) {
            statusEl.textContent = "Chưa kết nối với trang. Hãy mở bài tập hoặc tải lại trang.";
            return;
        }

        renderRequestsUI(response);

        if (response.hasNetwork && response.networkCount > 0) {
            const modeText = response.mode === "manual" ? "Thủ công" : "Tự động";
            statusEl.innerHTML =
                `<i class="fa-solid fa-tower-broadcast" style="color:#059669"></i> <strong>Đã bắt ${response.networkCount} câu</strong> (Chế độ: ${modeText})!<br>` +
                `Bài: <em>${escapeHtml(response.title || "Bài tập")}</em>`;
            openBtn.innerHTML = `<i class="fa-solid fa-rocket"></i> Mở trợ lý AI (${response.networkCount} câu)`;
        } else {
            statusEl.innerHTML =
                `<i class="fa-solid fa-shield-halved" style="color:#059669"></i> <strong>Chế độ ẩn danh: Sẵn sàng</strong><br>` +
                `<em>Không tự động quét DOM. Bấm nút bên dưới khi bạn cần quét.</em>`;
        }
    } catch (_) {
        statusEl.innerHTML =
            `<i class="fa-solid fa-shield-halved" style="color:#059669"></i> <strong>Chế độ ẩn danh: Sẵn sàng</strong><br>` +
            `<em>Hãy tải lại trang bài tập nếu bạn vừa cài extension.</em>`;
    }
}

// Chuyển sang chế độ Tự động
modeAutoBtn.addEventListener("click", async () => {
    try {
        const res = await sendToPage({
            type: "SAH_SET_MODE",
            mode: "auto"
        });
        if (res && res.ok) {
            await checkPassiveStatus();
        }
    } catch (err) {
        alert("Không thể đổi chế độ: " + err.message);
    }
});

// Chuyển sang chế độ Thủ công
modeManualBtn.addEventListener("click", async () => {
    try {
        const res = await sendToPage({
            type: "SAH_SET_MODE",
            mode: "manual"
        });
        if (res && res.ok) {
            await checkPassiveStatus();
        }
    } catch (err) {
        alert("Không thể đổi chế độ: " + err.message);
    }
});

// Thay đổi lựa chọn request trong dropdown
requestSelect.addEventListener("change", async () => {
    const chosenId = requestSelect.value;
    if (!chosenId) return;

    try {
        statusEl.textContent = "Đang chuyển sang request đã chọn...";
        const res = await sendToPage({
            type: "SAH_SELECT_REQUEST",
            id: chosenId
        });

        if (res && res.ok) {
            CURRENT_SELECTED_ID = chosenId;
            CURRENT_MODE = "manual";
            updateSelectedReqInfo();
            statusEl.innerHTML =
                `<i class="fa-solid fa-bullseye" style="color:#0d9488"></i> Đã chọn thủ công <strong>${res.questionCount} câu</strong>!<br>` +
                `Bài: <em>${escapeHtml(res.title)}</em>`;
            openBtn.innerHTML = `<i class="fa-solid fa-rocket"></i> Mở trợ lý AI (${res.questionCount} câu)`;
        } else {
            alert(res?.message || "Không thể chọn request này.");
        }
    } catch (err) {
        alert("Lỗi chọn request: " + err.message);
    }
});

// Lưu cài đặt phương án
savePrefBtn.addEventListener("click", async () => {
    try {
        const res = await sendToPage({
            type: "SAH_SAVE_PREFERENCES",
            mode: CURRENT_MODE
        });
        if (res && res.ok) {
            saveStatus.innerHTML = `<i class="fa-solid fa-check"></i> Đã lưu cài đặt!`;
            setTimeout(() => { saveStatus.textContent = ""; }, 3000);
        }
    } catch (err) {
        alert("Lỗi lưu cài đặt: " + err.message);
    }
});

// 1. Mở trợ lý AI
openBtn.addEventListener("click", async () => {
    statusEl.textContent = "Đang mở cửa sổ trợ lý...";

    try {
        const response = await sendToPage({
            type: "SAH_OPEN",
            requestId: CURRENT_MODE === "manual" ? CURRENT_SELECTED_ID : null
        });

        if (!response?.ok) {
            if (response?.reason === "popup_blocked" && response.html) {
                statusEl.textContent = "Đang mở cửa sổ trợ lý trực tiếp...";
                const viewer = window.open(
                    "about:blank",
                    "student_ai_helper_viewer",
                    [
                        "width=720",
                        "height=880",
                        "resizable=yes",
                        "scrollbars=yes"
                    ].join(",")
                );

                if (viewer) {
                    viewer.document.open();
                    viewer.document.write(response.html);
                    viewer.document.close();

                    attachPopupViewerHandlers(viewer, response);
                    statusEl.textContent = `Đã mở trợ lý với ${response.count} câu hỏi.`;
                    return;
                }

                statusEl.textContent = "Trình duyệt đã chặn pop-up. Vui lòng cho phép mở cửa sổ mới.";
                return;
            }
            throw new Error(response?.message || "Chưa có câu hỏi để mở.");
        }

        statusEl.textContent = `Đã mở trợ lý với ${response.count} câu hỏi.`;
    } catch (error) {
        statusEl.textContent = error.message || "Không thể mở trợ lý.";
    }
});

function attachPopupViewerHandlers(viewer, res) {
    if (!viewer) return;
    const doc = viewer.document;
    if (!doc) return;

    function showToast(text) {
        const el = doc.getElementById("message");
        if (!el) return;
        el.textContent = text;
        el.classList.add("show");
        setTimeout(() => el.classList.remove("show"), 2400);
    }

    const copyBtn = doc.getElementById("copyPromptBtn");
    if (copyBtn) {
        copyBtn.onclick = async () => {
            try {
                await navigator.clipboard.writeText(res.prompt || "");
                showToast("Đã sao chép prompt gửi AI vào bộ nhớ tạm!");
            } catch (_) {
                const ta = doc.getElementById("aiPromptArea");
                if (ta) {
                    const p = doc.getElementById("promptPanel");
                    if (p) p.style.display = "block";
                    ta.select();
                }
                showToast("Hãy sao chép prompt từ ô hiển thị!");
            }
        };
    }

    const toggleInputBtn = doc.getElementById("toggleInputBtn");
    const aiPanel = doc.getElementById("aiPanel");
    if (toggleInputBtn && aiPanel) {
        toggleInputBtn.onclick = () => {
            aiPanel.style.display = aiPanel.style.display === "none" ? "block" : "none";
        };
    }

    const toggleJsonBtn = doc.getElementById("toggleJsonBtn");
    const jsonPanel = doc.getElementById("jsonPanel");
    if (toggleJsonBtn && jsonPanel) {
        toggleJsonBtn.onclick = () => {
            jsonPanel.style.display = jsonPanel.style.display === "none" ? "block" : "none";
        };
    }

    const applyResultBtn = doc.getElementById("applyResultBtn");
    if (applyResultBtn) {
        applyResultBtn.onclick = async () => {
            const aiInput = doc.getElementById("aiInput");
            if (!aiInput || !aiInput.value.trim()) {
                showToast("Chưa có kết quả AI để điền.");
                return;
            }
            try {
                let text = aiInput.value.trim();
                text = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/, "").trim();
                const parsed = JSON.parse(text);
                const answers = Array.isArray(parsed) ? parsed : (parsed.answers || parsed.data);
                showToast("Đây là kết quả của trí tuệ nhân tạo, hãy kiểm tra kĩ nếu sai! Chúc các em một ngày tốt lành.");
                const applyRes = await sendToPage({ type: "SAH_APPLY_ANSWERS", answers });
                if (applyRes && applyRes.detail && applyRes.detail.type === "step") {
                    showToast(`Đã chọn đáp án [${applyRes.detail.answer}] cho Câu ${applyRes.detail.number}!`);
                } else {
                    showToast(`Đã điền xong ${applyRes?.count || 0} câu hỏi!`);
                }
            } catch (e) {
                showToast("Lỗi điền đáp án: " + e.message);
            }
        };
    }
}

// 2. Quét Network
scanNetBtn.addEventListener("click", async () => {
    statusEl.textContent = "Đang đọc dữ liệu từ các gói tin Network...";

    try {
        const response = await sendToPage({
            type: "SAH_SCAN_NETWORK",
            requestId: CURRENT_MODE === "manual" ? CURRENT_SELECTED_ID : null,
            refresh: true
        });

        if (!response || !response.ok) {
            statusEl.textContent = response?.message || "Chưa có gói tin trong bộ nhớ. Hãy tải lại bài tập hoặc dán JSON.";
            return;
        }

        await checkPassiveStatus();

        statusEl.innerHTML =
            `<i class="fa-solid fa-tower-broadcast" style="color:#059669"></i> <strong>Đã trích xuất ${response.count} câu</strong> từ Network!<br>` +
            `Bài: ${escapeHtml(response.title)}`;
        openBtn.innerHTML = `<i class="fa-solid fa-rocket"></i> Mở trợ lý AI (${response.count} câu)`;

        if (response.totalRequests > 1) {
            setTimeout(() => {
                const wantSave = confirm(
                    `Đã thu thập ${response.totalRequests} request ứng viên từ Network.\n` +
                    `Bạn có muốn LƯU CÀI ĐẶT phương án lấy đề bài (${response.mode === "manual" ? "Thủ công" : "Tự động"}) không?`
                );
                if (wantSave) {
                    sendToPage({
                        type: "SAH_SAVE_PREFERENCES",
                        mode: response.mode
                    }).then(() => {
                        saveStatus.innerHTML = `<i class="fa-solid fa-check"></i> Đã lưu cấu hình!`;
                        setTimeout(() => { saveStatus.textContent = ""; }, 3000);
                    });
                }
            }, 300);
        }
    } catch (error) {
        statusEl.textContent = "Lỗi đọc dữ liệu: " + error.message;
    }
});

// 3. Quét DOM
scanDomBtn.addEventListener("click", async () => {
    statusEl.textContent = "Đang đọc các phần tử câu hỏi trên trang...";

    try {
        const response = await sendToPage({
            type: "SAH_SCAN_DOM"
        });

        if (!response || !response.ok) {
            statusEl.textContent = "Không tìm thấy phần tử câu hỏi nào trên giao diện trang.";
            return;
        }

        statusEl.innerHTML =
            `<i class="fa-regular fa-file-lines" style="color:#0d9488"></i> Tìm thấy <strong>${response.count} câu</strong> trên DOM.<br>` +
            `Bài: ${escapeHtml(response.title)}`;
        openBtn.innerHTML = `<i class="fa-solid fa-rocket"></i> Mở trợ lý AI (${response.count} câu)`;
    } catch (error) {
        statusEl.textContent = "Lỗi quét DOM: " + error.message;
    }
});

// 4. Toggle dán JSON thủ công
togglePasteBtn.addEventListener("click", () => {
    const isHidden = pasteBox.style.display === "none";
    pasteBox.style.display = isHidden ? "block" : "none";
    if (isHidden) {
        jsonInput.focus();
    }
});

// 5. Submit JSON thủ công
submitJsonBtn.addEventListener("click", async () => {
    const raw = jsonInput.value.trim();
    if (!raw) {
        alert("Vui lòng dán chuỗi JSON vào ô trước khi bấm Nạp.");
        return;
    }

    try {
        const parsed = JSON.parse(raw);
        statusEl.textContent = "Đang nạp dữ liệu JSON...";

        const response = await sendToPage({
            type: "SAH_LOAD_JSON",
            json: parsed
        });

        if (!response || !response.ok) {
            alert(response?.message || "Không thể phân tích dữ liệu câu hỏi từ JSON này.");
            return;
        }

        statusEl.innerHTML =
            `<i class="fa-solid fa-bullseye" style="color:#059669"></i> Đã nạp thành công <strong>${response.count} câu hỏi</strong>!<br>` +
            `Bài: ${escapeHtml(response.title)}`;
        pasteBox.style.display = "none";
        jsonInput.value = "";

        await checkPassiveStatus();
    } catch (err) {
        alert("Chuỗi vừa dán không phải là JSON hợp lệ: " + err.message);
    }
});

/* ===================================================
   XỬ LÝ NẠP KẾT QUẢ AI & TỰ ĐỘNG ĐIỀN TRÊN TRANG LÀM BÀI
   =================================================== */
function parseAIResultJSON(raw) {
    let text = String(raw || "").trim();
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    text = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/, "").trim();
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed.answers)) return parsed.answers;
    if (Array.isArray(parsed.data)) return parsed.data;
    throw new Error("Dữ liệu JSON không chứa mảng kết quả đáp án hợp lệ.");
}

function renderAiAnswerPreview(answers) {
    if (!Array.isArray(answers) || answers.length === 0) {
        aiPreviewBox.style.display = "none";
        CURRENT_AI_ANSWERS = null;
        return;
    }

    CURRENT_AI_ANSWERS = answers;
    aiAnswerBadge.innerHTML = `<i class="fa-solid fa-check"></i> Đã sẵn sàng (${answers.length} câu)`;
    aiPreviewBox.style.display = "block";

    aiAnswerList.innerHTML = answers.map(item => {
        const num = item.number || "?";
        let ansText = "";
        if (item.answer !== undefined && item.answer !== null && String(item.answer).trim() !== "") {
            ansText = String(item.answer);
        } else if (item.answers && typeof item.answers === "object") {
            ansText = Object.entries(item.answers)
                .map(([k, v]) => `${k}:${v ? "Đ" : "S"}`)
                .join(" | ");
        } else {
            ansText = "Chưa có";
        }
        return `
            <div class="ai-ans-item">
                <span class="ai-ans-num">Câu ${escapeHtml(num)}:</span>
                <span class="ai-ans-val">${escapeHtml(ansText)}</span>
            </div>
        `;
    }).join("");
}

async function applyLoadedAnswers(answers, silent = false) {
    if (!Array.isArray(answers) || !answers.length) return null;

    if (!silent) {
        statusEl.innerHTML = `<i class="fa-solid fa-wand-magic-sparkles" style="color:#0d9488"></i> Đang tự động chọn và tô vàng đáp án...`;
    }

    const res = await sendToPage({
        type: "SAH_APPLY_ANSWERS",
        answers
    });

    if (!silent) {
        if (res && res.detail && res.detail.type === "step") {
            statusEl.innerHTML = `<i class="fa-solid fa-highlighter" style="color:#0d9488"></i> Đã tự chọn và tô vàng đáp án <strong>[${escapeHtml(res.detail.answer)}]</strong> cho Câu ${escapeHtml(res.detail.number)}.`;
        } else {
            statusEl.innerHTML = `<i class="fa-solid fa-highlighter" style="color:#0d9488"></i> Đã tự chọn và tô vàng <strong>${res?.count || 0} câu</strong> trên trang.`;
        }
    }
    return res;
}

// 1. Nút Nạp đáp án AI từ Textarea
if (loadAiBtn) {
    loadAiBtn.addEventListener("click", async () => {
        const raw = aiJsonTextarea.value.trim();
        if (!raw) {
            alert("Vui lòng dán chuỗi JSON kết quả từ AI vào ô trước khi bấm Nạp!");
            return;
        }

        try {
            const answers = parseAIResultJSON(raw);
            renderAiAnswerPreview(answers);

            try {
                if (chrome.storage && chrome.storage.local) {
                    chrome.storage.local.set({ LAST_AI_RESULTS: answers });
                }
            } catch (_) {}

            if (autoApplyAiToggle?.checked) {
                await applyLoadedAnswers(answers);
            } else {
                statusEl.innerHTML = `<i class="fa-solid fa-check" style="color:#059669"></i> Đã nạp thành công <strong>${answers.length} đáp án AI</strong>!`;
            }
        } catch (err) {
            alert("Lỗi đọc kết quả AI: " + err.message);
        }
    });
}

// 2. Nút Dán nhanh từ Clipboard
if (pasteClipboardBtn) {
    pasteClipboardBtn.addEventListener("click", async () => {
        try {
            const text = await navigator.clipboard.readText();
            if (!text || !text.trim()) {
                alert("Bộ nhớ tạm (clipboard) đang trống!");
                return;
            }
            aiJsonTextarea.value = text.trim();
            loadAiBtn.click();
        } catch (err) {
            alert("Không thể đọc clipboard: " + err.message + ". Vui lòng dùng Ctrl+V để dán trực tiếp.");
        }
    });
}

// 3. Nút Xóa kết quả
if (clearAiBtn) {
    clearAiBtn.addEventListener("click", () => {
        CURRENT_AI_ANSWERS = null;
        aiPreviewBox.style.display = "none";
        aiJsonTextarea.value = "";
        try {
            if (chrome.storage && chrome.storage.local) {
                chrome.storage.local.remove(["LAST_AI_RESULTS"]);
            }
        } catch (_) {}
        statusEl.textContent = "Đã xóa kết quả đáp án AI.";
    });
}

// 4. Toggle ẩn/hiện hộp nhập AI
if (toggleAiBoxBtn) {
    toggleAiBoxBtn.addEventListener("click", () => {
        const isHidden = aiInputContainer.style.display === "none";
        aiInputContainer.style.display = isHidden ? "block" : "none";
        if (toggleAiIcon) {
            toggleAiIcon.className = isHidden ? "fa-solid fa-chevron-down" : "fa-solid fa-chevron-right";
        }
    });
}

/* =========================================================
   APPLY MODE (Default / Version 1)
   ========================================================= */
if (applyAnswersBtn) {
    applyAnswersBtn.addEventListener("click", () => {
        if (!CURRENT_AI_ANSWERS || !CURRENT_AI_ANSWERS.length) {
            alert(
                "Chưa có danh sách đáp án AI để áp dụng. " +
                "Hãy nạp kết quả AI trước!"
            );
            return;
        }

        if (!applyModeBox) {
            return;
        }

        const isHidden =
            applyModeBox.style.display === "none" ||
            !applyModeBox.style.display;

        applyModeBox.style.display =
            isHidden ? "block" : "none";
    });
}

async function runApplyAnswersMode(mode) {
    if (!CURRENT_AI_ANSWERS || !CURRENT_AI_ANSWERS.length) {
        alert("Chưa có đáp án AI.");
        return;
    }

    if (applyDefaultBtn) applyDefaultBtn.disabled = true;
    if (applyV1Btn) applyV1Btn.disabled = true;

    try {
        if (mode === "v1") {
            statusEl.innerHTML = `
                <i class="fa-solid fa-forward-step" style="color:#0d9488"></i>
                <strong>Version 1:</strong>
                Đang chọn đáp án và trả lời từng câu...
            `;

            const res = await sendToPage({
                type: "SAH_APPLY_STEP_V1",
                answers: CURRENT_AI_ANSWERS
            });

            if (!res || res.ok === false) {
                throw new Error(res?.message || "Version 1 không thể áp dụng.");
            }

            statusEl.innerHTML = `
                <i class="fa-solid fa-circle-check" style="color:#059669"></i>
                Version 1 đã xử lý <strong>${res.count || 0} câu</strong>.
                ${res.message ? `<br><small>${escapeHtml(res.message)}</small>` : ""}
            `;
        } else {
            statusEl.innerHTML = `
                <i class="fa-solid fa-wand-magic-sparkles" style="color:#0d9488"></i>
                Đang áp dụng đáp án theo chế độ Default...
            `;

            const res = await sendToPage({
                type: "SAH_APPLY_ANSWERS",
                answers: CURRENT_AI_ANSWERS
            });

            if (!res || res.ok === false) {
                throw new Error(res?.message || "Không thể áp dụng đáp án.");
            }

            if (res.detail && res.detail.type === "step") {
                statusEl.innerHTML = `
                    <i class="fa-solid fa-circle-check" style="color:#059669"></i>
                    Đã chọn đáp án <strong>[${escapeHtml(res.detail.answer)}]</strong> cho Câu ${res.detail.number}.
                `;
            } else {
                statusEl.innerHTML = `
                    <i class="fa-solid fa-circle-check" style="color:#059669"></i>
                    Đã áp dụng <strong>${res.count || 0} câu</strong>.
                `;
            }
        }

        if (applyModeBox) {
            applyModeBox.style.display = "none";
        }
    } catch (err) {
        statusEl.innerHTML = `
            <i class="fa-solid fa-circle-xmark" style="color:#dc2626"></i>
            ${escapeHtml(err.message)}
        `;
    } finally {
        if (applyDefaultBtn) applyDefaultBtn.disabled = false;
        if (applyV1Btn) applyV1Btn.disabled = false;
    }
}

if (applyDefaultBtn) {
    applyDefaultBtn.addEventListener("click", () => runApplyAnswersMode("default"));
}

if (applyV1Btn) {
    applyV1Btn.addEventListener("click", () => runApplyAnswersMode("v1"));
}

// Lưu tùy chọn tự động áp dụng đáp án
if (autoApplyAiToggle) {
    try {
        chrome.storage.local.get(["sah_auto_apply_ai"], res => {
            autoApplyAiToggle.checked = res?.sah_auto_apply_ai !== false;
        });
    } catch (_) {}

    autoApplyAiToggle.addEventListener("change", () => {
        try {
            chrome.storage.local.set({ sah_auto_apply_ai: autoApplyAiToggle.checked });
        } catch (_) {}
    });
}

// Đồng bộ realtime khi background.js cập nhật job hoặc đáp án
try {
    if (chrome.storage && chrome.storage.onChanged) {
        chrome.storage.onChanged.addListener((changes, areaName) => {
            if (areaName !== "local") return;
            if (changes[AI_JOB_KEY]) {
                renderAiJobStatus(changes[AI_JOB_KEY].newValue);
            }
            if (changes.LAST_AI_RESULTS) {
                const next = changes.LAST_AI_RESULTS.newValue;
                if (Array.isArray(next) && next.length > 0) {
                    renderAiAnswerPreview(next);
                } else {
                    renderAiAnswerPreview([]);
                }
            }
            if (changes[AI_CONFIG_KEY]) {
                CURRENT_AI_CONFIG = changes[AI_CONFIG_KEY].newValue || null;
                renderAiConfigSummary(CURRENT_AI_CONFIG);
            }
        });
    }
} catch (_) {}

// Khôi phục dữ liệu đã lưu khi mở popup
try {
    if (chrome.storage && chrome.storage.local) {
        chrome.storage.local.get(["LAST_AI_RESULTS", AI_CONFIG_KEY, AI_JOB_KEY], res => {
            if (res && Array.isArray(res.LAST_AI_RESULTS) && res.LAST_AI_RESULTS.length > 0) {
                renderAiAnswerPreview(res.LAST_AI_RESULTS);
            }

            CURRENT_AI_CONFIG = res?.[AI_CONFIG_KEY] || null;
            applyConfigToForm(CURRENT_AI_CONFIG);
            renderAiConfigSummary(CURRENT_AI_CONFIG);

            if (res?.[AI_JOB_KEY]) {
                const job = res[AI_JOB_KEY];
                // Chỉ hiển thị trạng thái job nếu đang chạy hoặc vừa chạy gần đây (< 15 phút)
                const isRecent = !job.updatedAt || (Date.now() - job.updatedAt < 15 * 60 * 1000);
                if (job.status === "running" || isRecent) {
                    renderAiJobStatus(job);
                }
            }
        });
    }
} catch (_) {}

checkPassiveStatus();
