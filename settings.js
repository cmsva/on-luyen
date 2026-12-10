const AI_CONFIG_KEY = "sah_ai_config";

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

const savedBadge = document.getElementById("savedBadge");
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
const closeTabBtn = document.getElementById("closeTabBtn");

let FORM_AUTH_TYPE = "bearer";
let LOADED_MODELS = [];
let LAST_TEST_OK_AT = null;

function escapeHtml(text) {
    return String(text ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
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

function setAuthTypeUI(authType) {
    FORM_AUTH_TYPE = authType === "api-key" ? "api-key" : "bearer";
    aiAuthBearerBtn.classList.toggle("active", FORM_AUTH_TYPE === "bearer");
    aiAuthApiKeyBtn.classList.toggle("active", FORM_AUTH_TYPE === "api-key");
}

function showFeedback(type, htmlMessage) {
    aiSettingsFeedback.style.display = "block";
    aiSettingsFeedback.className = `settings-feedback is-${type}`;
    aiSettingsFeedback.innerHTML = htmlMessage;
}

function hideFeedback() {
    aiSettingsFeedback.style.display = "none";
    aiSettingsFeedback.textContent = "";
}

function renderSavedBadge(config) {
    const isReady = Boolean(config && config.baseUrl && config.apiKey && config.model);
    if (!isReady) {
        savedBadge.className = "saved-badge is-empty";
        savedBadge.innerHTML = `<i class="fa-solid fa-circle-info"></i> Chưa lưu cấu hình`;
        return;
    }

    const preset = AI_PROVIDER_DEFAULTS[config.provider] || AI_PROVIDER_DEFAULTS.openai;
    savedBadge.className = "saved-badge";
    savedBadge.innerHTML = `<i class="fa-solid fa-circle-check"></i> Đã lưu: ${escapeHtml(preset.label)} • ${escapeHtml(config.model)}`;
}

function renderModelOptions(models, selectedModel = "") {
    LOADED_MODELS = Array.isArray(models) ? models : [];

    if (!LOADED_MODELS.length) {
        aiModelSelect.innerHTML = `<option value="">-- Bấm Load Model hoặc nhập mã model thủ công bên dưới --</option>`;
        return;
    }

    const opts = [`<option value="">-- Chọn model (${LOADED_MODELS.length} model) --</option>`];
    for (const m of LOADED_MODELS) {
        const isSel = selectedModel && m === selectedModel ? "selected" : "";
        opts.push(`<option value="${escapeHtml(m)}" ${isSel}>${escapeHtml(m)}</option>`);
    }
    aiModelSelect.innerHTML = opts.join("");
}

function getFormConfig() {
    const provider = aiProviderSelect.value || "openai";
    const baseUrl = aiBaseUrlInput.value.trim();
    const apiKey = aiApiKeyInput.value.trim();
    const manualModel = aiManualModelInput.value.trim();
    const selectModel = aiModelSelect.value.trim();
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

function applyConfigToForm(config) {
    const provider = config?.provider && AI_PROVIDER_DEFAULTS[config.provider]
        ? config.provider
        : "openai";
    const preset = AI_PROVIDER_DEFAULTS[provider];

    aiProviderSelect.value = provider;
    setAuthTypeUI(config?.authType || preset.authType);

    aiBaseUrlInput.value = config?.baseUrl || preset.baseUrl;
    aiBaseUrlInput.placeholder = preset.baseUrl;
    aiApiKeyInput.value = config?.apiKey || "";
    aiManualModelInput.value = config?.model || "";
    aiManualModelInput.placeholder = preset.placeholderModel;

    renderModelOptions(config?.loadedModels || [], config?.model || "");
    LAST_TEST_OK_AT = config?.testedAt || null;
    renderSavedBadge(config);
}

// Đổi Provider -> gợi ý Base URL & Auth mặc định
aiProviderSelect.addEventListener("change", () => {
    const provider = aiProviderSelect.value;
    const preset = AI_PROVIDER_DEFAULTS[provider] || AI_PROVIDER_DEFAULTS.openai;

    const currentUrl = aiBaseUrlInput.value.trim();
    const defaultUrls = Object.values(AI_PROVIDER_DEFAULTS).map(p => p.baseUrl);
    if (!currentUrl || defaultUrls.includes(currentUrl)) {
        aiBaseUrlInput.value = preset.baseUrl;
    }
    aiBaseUrlInput.placeholder = preset.baseUrl;
    aiManualModelInput.placeholder = preset.placeholderModel;

    setAuthTypeUI(preset.authType);
    hideFeedback();
});

aiAuthBearerBtn.addEventListener("click", () => setAuthTypeUI("bearer"));
aiAuthApiKeyBtn.addEventListener("click", () => setAuthTypeUI("api-key"));

toggleApiKeyBtn.addEventListener("click", () => {
    const isPassword = aiApiKeyInput.type === "password";
    aiApiKeyInput.type = isPassword ? "text" : "password";
    const icon = toggleApiKeyBtn.querySelector("i");
    if (icon) {
        icon.className = isPassword ? "fa-regular fa-eye-slash" : "fa-regular fa-eye";
    }
});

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

// Load danh sách model từ Gateway
loadModelsBtn.addEventListener("click", async () => {
    const cfg = getFormConfig();
    if (!cfg.baseUrl) {
        showFeedback("error", `<i class="fa-solid fa-circle-xmark"></i> Vui lòng nhập <strong>Base URL</strong> trước.`);
        return;
    }
    if (!cfg.apiKey) {
        showFeedback("error", `<i class="fa-solid fa-circle-xmark"></i> Vui lòng nhập <strong>API Key</strong> trước.`);
        return;
    }

    loadModelsBtn.disabled = true;
    loadModelsBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang tải...`;
    showFeedback("info", `<i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách model từ Gateway...`);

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
        if (!cfg.model && preferredModel) {
            aiManualModelInput.value = preferredModel;
        }

        showFeedback(
            "success",
            `<i class="fa-solid fa-circle-check"></i> Đã tải thành công <strong>${res.models.length} model</strong> từ <code>${escapeHtml(res.endpoint || "")}</code>.`
        );
    } catch (err) {
        showFeedback(
            "error",
            `<i class="fa-solid fa-circle-xmark"></i> Lỗi Load Model: ${escapeHtml(err.message)}<br><small>Bạn vẫn có thể nhập mã model thủ công ở ô bên dưới.</small>`
        );
    } finally {
        loadModelsBtn.disabled = false;
        loadModelsBtn.innerHTML = `<i class="fa-solid fa-rotate"></i> Load Model`;
    }
});

// Test thử kết nối
testAiConfigBtn.addEventListener("click", async () => {
    const cfg = getFormConfig();
    if (!cfg.baseUrl || !cfg.apiKey || !cfg.model) {
        showFeedback(
            "error",
            `<i class="fa-solid fa-circle-xmark"></i> Vui lòng nhập đủ <strong>Base URL</strong>, <strong>API Key</strong> và <strong>Mã Model</strong> trước khi test.`
        );
        return;
    }

    testAiConfigBtn.disabled = true;
    testAiConfigBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Đang test...`;
    showFeedback("info", `<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi yêu cầu kiểm tra tới <strong>${escapeHtml(cfg.model)}</strong>...`);

    try {
        const res = await sendToBackground({
            type: "SAH_AI_TEST_CONFIG",
            config: cfg
        });

        if (!res || !res.ok) {
            throw new Error(res?.message || "Kết nối thất bại.");
        }

        LAST_TEST_OK_AT = Date.now();
        showFeedback(
            "success",
            `<i class="fa-solid fa-circle-check"></i> <strong>Test kết nối thành công!</strong> (${res.latencyMs}ms)<br>` +
            `Model: <strong>${escapeHtml(res.model || cfg.model)}</strong> • Phản hồi: <em>${escapeHtml(res.reply || "OK")}</em><br>` +
            `<small>Bấm <strong>Lưu cài đặt</strong> để lưu lại cho các lần dùng sau.</small>`
        );
    } catch (err) {
        LAST_TEST_OK_AT = null;
        showFeedback(
            "error",
            `<i class="fa-solid fa-circle-xmark"></i> <strong>Test thất bại:</strong> ${escapeHtml(err.message)}`
        );
    } finally {
        testAiConfigBtn.disabled = false;
        testAiConfigBtn.innerHTML = `<i class="fa-solid fa-vial"></i> Test thử kết nối`;
    }
});

// Lưu cài đặt vào chrome.storage.local
saveAiConfigBtn.addEventListener("click", async () => {
    const cfg = getFormConfig();
    if (!cfg.baseUrl || !cfg.apiKey || !cfg.model) {
        showFeedback(
            "error",
            `<i class="fa-solid fa-circle-xmark"></i> Cần nhập đủ <strong>Base URL</strong>, <strong>API Key</strong> và <strong>Mã Model</strong> để lưu.`
        );
        return;
    }

    try {
        await chrome.storage.local.set({ [AI_CONFIG_KEY]: cfg });
        renderSavedBadge(cfg);
        showFeedback(
            "success",
            `<i class="fa-solid fa-check"></i> <strong>Đã lưu cấu hình AI thành công!</strong> Giờ bạn có thể đóng tab này và bấm <strong>Hỏi AI</strong> ngay trong popup.`
        );
    } catch (err) {
        showFeedback(
            "error",
            `<i class="fa-solid fa-circle-xmark"></i> Lỗi lưu cài đặt: ${escapeHtml(err.message)}`
        );
    }
});

// Đóng tab cài đặt
closeTabBtn.addEventListener("click", () => {
    window.close();
});

// Khôi phục cấu hình đã lưu khi mở trang
chrome.storage.local.get([AI_CONFIG_KEY], res => {
    applyConfigToForm(res?.[AI_CONFIG_KEY] || null);

    // Nếu được mở từ nút Hỏi AI khi chưa cấu hình
    const params = new URLSearchParams(window.location.search);
    if (params.get("setup") === "1") {
        showFeedback(
            "info",
            `<i class="fa-solid fa-circle-info"></i> Hãy nhập <strong>Base URL</strong>, <strong>API Key</strong>, chọn/nhập <strong>Model</strong>, bấm <strong>Test thử</strong> rồi <strong>Lưu cài đặt</strong>.`
        );
    }
});
