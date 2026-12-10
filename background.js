/**
 * Student AI Helper - Background Service Worker (AI API Gateway Engine)
 * Hỗ trợ: OpenAI, Anthropic, DeepSeek, MiniMax & Custom API Gateway
 * Xác thực: Bearer (Authorization) hoặc API-Key (x-api-key)
 */

const AI_CONFIG_KEY = "sah_ai_config";
const AI_JOB_KEY = "sah_ai_job";

const PROVIDER_PRESETS = {
    openai: {
        label: "OpenAI",
        protocol: "openai",
        defaultBaseUrl: "https://api.openai.com/v1",
        defaultAuthType: "bearer"
    },
    anthropic: {
        label: "Anthropic",
        protocol: "anthropic",
        defaultBaseUrl: "https://api.anthropic.com/v1",
        defaultAuthType: "api-key"
    },
    deepseek: {
        label: "DeepSeek",
        protocol: "openai",
        defaultBaseUrl: "https://api.deepseek.com/v1",
        defaultAuthType: "bearer"
    },
    minimax: {
        label: "MiniMax",
        protocol: "openai",
        defaultBaseUrl: "https://api.minimax.io/v1",
        defaultAuthType: "bearer"
    }
};

function getProviderPreset(provider) {
    const key = String(provider || "openai").toLowerCase().trim();
    return PROVIDER_PRESETS[key] || PROVIDER_PRESETS.openai;
}

function normalizeBaseUrl(rawUrl) {
    let url = String(rawUrl || "").trim();
    if (!url) return "";
    url = url.replace(/\/+$/, "");
    // Loại bỏ hậu tố endpoint nếu người dùng dán full URL
    url = url
        .replace(/\/chat\/completions$/i, "")
        .replace(/\/messages$/i, "")
        .replace(/\/models$/i, "")
        .replace(/\/+$/, "");
    return url;
}

function buildCandidateUrls(rawBaseUrl, endpointPath) {
    const clean = normalizeBaseUrl(rawBaseUrl);
    if (!clean) return [];

    const path = endpointPath.startsWith("/") ? endpointPath : "/" + endpointPath;
    const hasVersionSegment = /\/v\d+[a-z0-9_-]*$/i.test(clean);

    if (hasVersionSegment) {
        return [clean + path];
    }

    // Nếu người dùng nhập domain gốc (vd: https://gateway.example.com)
    // ưu tiên thử /v1/... trước, nếu 404 mới fallback sang /...
    const urls = [clean + "/v1" + path, clean + path];
    return Array.from(new Set(urls));
}

function buildAuthHeaders(config, protocol) {
    const apiKey = String(config.apiKey || "").trim();
    const authType = String(config.authType || "bearer").toLowerCase().trim();

    const headers = {
        "Content-Type": "application/json",
        "Accept": "application/json"
    };

    if (apiKey) {
        if (authType === "api-key") {
            headers["x-api-key"] = apiKey;
        } else {
            headers["Authorization"] = `Bearer ${apiKey}`;
        }
    }

    if (protocol === "anthropic") {
        headers["anthropic-version"] = "2023-06-01";
        headers["anthropic-dangerous-direct-browser-access"] = "true";
    }

    return headers;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 120000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, {
            ...options,
            signal: controller.signal
        });
        return res;
    } catch (err) {
        if (err && err.name === "AbortError") {
            throw new Error(`Hết thời gian chờ (${Math.round(timeoutMs / 1000)}s) khi gọi ${url}`);
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

async function parseErrorDetail(response) {
    let rawText = "";
    try {
        rawText = await response.text();
    } catch (_) {}

    if (rawText) {
        try {
            const parsed = JSON.parse(rawText);
            const msg =
                parsed?.error?.message ||
                parsed?.message ||
                parsed?.detail ||
                (typeof parsed?.error === "string" ? parsed.error : "");
            if (msg) {
                return `HTTP ${response.status}: ${msg}`;
            }
        } catch (_) {}
        return `HTTP ${response.status}: ${rawText.slice(0, 220)}`;
    }

    return `HTTP ${response.status} ${response.statusText || ""}`.trim();
}

/* ===================================================
   1. LOAD MODELS FROM GATEWAY
   =================================================== */
async function loadModelsFromGateway(config) {
    const preset = getProviderPreset(config.provider);
    const baseUrl = normalizeBaseUrl(config.baseUrl || preset.defaultBaseUrl);
    const apiKey = String(config.apiKey || "").trim();

    if (!baseUrl) {
        throw new Error("Vui lòng nhập Base URL trước khi tải danh sách model.");
    }
    if (!apiKey) {
        throw new Error("Vui lòng nhập API Key trước khi tải danh sách model.");
    }

    const candidates = buildCandidateUrls(baseUrl, "/models");
    const headers = buildAuthHeaders(config, preset.protocol);
    delete headers["Content-Type"];

    let lastError = null;

    for (let i = 0; i < candidates.length; i++) {
        const url = candidates[i];
        try {
            const res = await fetchWithTimeout(url, { method: "GET", headers }, 20000);

            if (res.status === 404 && i < candidates.length - 1) {
                lastError = await parseErrorDetail(res);
                continue;
            }

            if (!res.ok) {
                throw new Error(await parseErrorDetail(res));
            }

            const json = await res.json();
            const rawList = Array.isArray(json)
                ? json
                : Array.isArray(json?.data)
                    ? json.data
                    : Array.isArray(json?.models)
                        ? json.models
                        : [];

            const models = rawList
                .map(item => {
                    if (typeof item === "string") return item.trim();
                    return String(item?.id || item?.name || item?.model || "").trim();
                })
                .filter(Boolean);

            const uniqueModels = Array.from(new Set(models)).sort((a, b) => a.localeCompare(b));

            if (!uniqueModels.length) {
                throw new Error("API trả về thành công nhưng không có model nào. Bạn có thể nhập mã model thủ công.");
            }

            return {
                ok: true,
                models: uniqueModels,
                endpoint: url
            };
        } catch (err) {
            lastError = err.message || String(err);
            if (i === candidates.length - 1) {
                throw new Error(lastError);
            }
        }
    }

    throw new Error(lastError || "Không thể tải danh sách model.");
}

/* ===================================================
   2. CHAT / MESSAGES INVOCATION (4 PROVIDERS)
   =================================================== */
function extractTextFromApiResponse(json, protocol) {
    if (!json || typeof json !== "object") return "";

    if (protocol === "anthropic" && Array.isArray(json.content)) {
        const textBlocks = json.content
            .filter(block => block && block.type === "text" && typeof block.text === "string")
            .map(block => block.text);
        if (textBlocks.length) {
            return textBlocks.join("\n").trim();
        }
    }

    // OpenAI / DeepSeek / MiniMax / OpenAI-compatible Gateway
    const choiceMsg = json.choices?.[0]?.message;
    if (choiceMsg) {
        if (typeof choiceMsg.content === "string") {
            return choiceMsg.content.trim();
        }
        if (Array.isArray(choiceMsg.content)) {
            return choiceMsg.content
                .map(part => (typeof part === "string" ? part : part?.text || ""))
                .join("\n")
                .trim();
        }
    }

    // Fallback các format gateway biến thể
    if (typeof json.output_text === "string") return json.output_text.trim();
    if (typeof json.reply === "string") return json.reply.trim();
    if (typeof json.text === "string") return json.text.trim();
    if (Array.isArray(json.content)) {
        return json.content.map(c => c?.text || "").join("\n").trim();
    }

    return "";
}

async function callGatewayChat(config, promptText, options = {}) {
    const preset = getProviderPreset(config.provider);
    const protocol = preset.protocol;
    const baseUrl = normalizeBaseUrl(config.baseUrl || preset.defaultBaseUrl);
    const apiKey = String(config.apiKey || "").trim();
    const model = String(config.model || "").trim();

    if (!baseUrl) throw new Error("Chưa cấu hình Base URL.");
    if (!apiKey) throw new Error("Chưa cấu hình API Key.");
    if (!model) throw new Error("Chưa chọn hoặc nhập mã Model.");

    const isTest = Boolean(options.isTest);
    const systemPrompt =
        options.systemPrompt ||
        "Bạn là trợ lý học tập AI chính xác. Chỉ trả về đúng JSON hợp lệ theo cấu trúc được yêu cầu, không thêm văn bản giải thích ngoài JSON.";

    const endpointPath = protocol === "anthropic" ? "/messages" : "/chat/completions";
    const candidates = buildCandidateUrls(baseUrl, endpointPath);
    const headers = buildAuthHeaders(config, protocol);

    const buildBody = (variant = "default") => {
        if (protocol === "anthropic") {
            return {
                model,
                max_tokens: isTest ? 24 : 8192,
                temperature: isTest ? 0 : 0.1,
                system: systemPrompt,
                messages: [
                    { role: "user", content: promptText }
                ]
            };
        }

        const body = {
            model,
            messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: promptText }
            ]
        };

        if (variant === "default") {
            body.temperature = isTest ? 0 : 0.1;
            if (isTest) {
                body.max_tokens = 24;
            }
        } else if (variant === "compat_no_temp") {
            // Dành cho các model reasoning không hỗ trợ temperature hoặc max_tokens
            if (isTest) {
                body.max_completion_tokens = 24;
            }
        } else if (variant === "minimal") {
            // Tối giản tuyệt đối cho gateway kén tham số
        }

        return body;
    };

    const timeoutMs = isTest ? 30000 : 180000;
    let lastError = null;

    for (let i = 0; i < candidates.length; i++) {
        const url = candidates[i];
        const variants = protocol === "anthropic" ? ["default"] : ["default", "compat_no_temp", "minimal"];

        for (let v = 0; v < variants.length; v++) {
            const res = await fetchWithTimeout(
                url,
                {
                    method: "POST",
                    headers,
                    body: JSON.stringify(buildBody(variants[v]))
                },
                timeoutMs
            );

            if (res.status === 404 && i < candidates.length - 1) {
                lastError = await parseErrorDetail(res);
                break; // Thử URL candidate tiếp theo
            }

            if (!res.ok) {
                const detail = await parseErrorDetail(res);
                // Nếu lỗi 400 do tham số temperature/max_tokens với model đặc thù, thử variant kế tiếp
                if (res.status === 400 && v < variants.length - 1) {
                    lastError = detail;
                    continue;
                }
                throw new Error(detail);
            }

            const json = await res.json();
            const text = extractTextFromApiResponse(json, protocol);

            if (!text) {
                throw new Error("API trả về thành công nhưng nội dung phản hồi trống.");
            }

            return {
                text,
                model: json?.model || model,
                endpoint: url,
                raw: json
            };
        }
    }

    throw new Error(lastError || "Không gọi được API Gateway.");
}

/* ===================================================
   3. PARSE JSON ĐÁP ÁN TỪ PHẢN HỒI AI
   =================================================== */
function stripThinkAndFences(rawText) {
    let text = String(rawText || "").trim();
    // Bỏ khối suy luận <think>...</think> (DeepSeek-R1 / MiniMax / Reasoning models)
    text = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

    // Nếu có khối ```json ... ``` thì lấy nội dung bên trong
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch && fenceMatch[1]) {
        return fenceMatch[1].trim();
    }

    return text
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();
}

function normalizeParsedAnswers(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.answers)) return parsed.answers;
    if (parsed && Array.isArray(parsed.data)) return parsed.data;
    if (parsed && Array.isArray(parsed.results)) return parsed.results;
    return null;
}

function extractAnswersFromAIResponse(rawText) {
    const cleaned = stripThinkAndFences(rawText);

    // 1. Parse trực tiếp
    try {
        const direct = normalizeParsedAnswers(JSON.parse(cleaned));
        if (direct && direct.length > 0) return direct;
    } catch (_) {}

    // 2. Thử trích vùng JSON object {...} hoặc array [...] bao ngoài
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
        try {
            const candidate = cleaned.slice(firstBrace, lastBrace + 1);
            const parsed = normalizeParsedAnswers(JSON.parse(candidate));
            if (parsed && parsed.length > 0) return parsed;
        } catch (_) {}
    }

    const firstBracket = cleaned.indexOf("[");
    const lastBracket = cleaned.lastIndexOf("]");
    if (firstBracket !== -1 && lastBracket > firstBracket) {
        try {
            const candidate = cleaned.slice(firstBracket, lastBracket + 1);
            const parsed = normalizeParsedAnswers(JSON.parse(candidate));
            if (parsed && parsed.length > 0) return parsed;
        } catch (_) {}
    }

    throw new Error("AI không trả về JSON đáp án hợp lệ. Phản hồi đầu: " + cleaned.slice(0, 140));
}

/* ===================================================
   4. QUẢN LÝ TRẠNG THÁI JOB CHẠY NGẦM
   =================================================== */
async function setJobState(patch) {
    const current = await getJobState();
    const next = {
        ...current,
        ...patch,
        updatedAt: Date.now()
    };
    await chrome.storage.local.set({ [AI_JOB_KEY]: next });
    return next;
}

async function getJobState() {
    const res = await chrome.storage.local.get([AI_JOB_KEY]);
    return (
        res?.[AI_JOB_KEY] || {
            status: "idle",
            message: "",
            error: null
        }
    );
}

async function getSavedAiConfig() {
    const res = await chrome.storage.local.get([AI_CONFIG_KEY]);
    return res?.[AI_CONFIG_KEY] || null;
}

async function runSolveJob({ tabId, prompt, questionCount, autoApply, configOverride }) {
    const config = configOverride || (await getSavedAiConfig());
    if (!config || !config.baseUrl || !config.apiKey || !config.model) {
        throw new Error("Chưa lưu cấu hình AI đầy đủ (Base URL, API Key, Model). Hãy mở Cài đặt AI trước.");
    }

    const preset = getProviderPreset(config.provider);

    await setJobState({
        status: "running",
        startedAt: Date.now(),
        finishedAt: null,
        tabId: tabId || null,
        questionCount: questionCount || 0,
        answerCount: 0,
        appliedCount: 0,
        provider: preset.label,
        model: config.model,
        message: `Đang gửi ${questionCount || 0} câu hỏi tới ${preset.label} (${config.model})...`,
        error: null
    });

    try {
        const result = await callGatewayChat(config, prompt, { isTest: false });
        const answers = extractAnswersFromAIResponse(result.text);

        // Lưu kết quả vào chrome.storage.local -> content.js tự nhận onChanged & highlight
        await chrome.storage.local.set({ LAST_AI_RESULTS: answers });

        let appliedCount = 0;
        let applyDetail = null;

        if (autoApply && tabId) {
            try {
                const applyRes = await chrome.tabs.sendMessage(tabId, {
                    type: "SAH_APPLY_ANSWERS",
                    answers
                });
                appliedCount = applyRes?.count || 0;
                applyDetail = applyRes?.detail || null;
            } catch (_) {
                // Tab có thể đã chuyển trang; đáp án vẫn đã được lưu trong storage
            }
        }

        const doneMsg = autoApply
            ? `AI xong ${answers.length} câu & đã tự nạp (${appliedCount} câu áp dụng ngay).`
            : `AI đã giải và nạp sẵn ${answers.length} đáp án.`;

        const finalState = await setJobState({
            status: "done",
            finishedAt: Date.now(),
            answerCount: answers.length,
            appliedCount,
            applyDetail,
            message: doneMsg,
            error: null
        });

        return {
            ok: true,
            answers,
            answerCount: answers.length,
            appliedCount,
            applyDetail,
            job: finalState
        };
    } catch (err) {
        const errMsg = err?.message || "Lỗi không xác định khi gọi API AI.";
        await setJobState({
            status: "error",
            finishedAt: Date.now(),
            message: errMsg,
            error: errMsg
        });
        throw new Error(errMsg);
    }
}

/* ===================================================
   5. MESSAGE ROUTER
   =================================================== */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !message.type) return false;

    if (message.type === "SAH_AI_LOAD_MODELS") {
        loadModelsFromGateway(message.config || {})
            .then(res => sendResponse(res))
            .catch(err => sendResponse({ ok: false, message: err.message }));
        return true;
    }

    if (message.type === "SAH_AI_TEST_CONFIG") {
        const started = Date.now();
        callGatewayChat(
            message.config || {},
            "Reply with exactly: OK",
            {
                isTest: true,
                systemPrompt: "You are a connectivity test endpoint. Reply with OK."
            }
        )
            .then(res => {
                sendResponse({
                    ok: true,
                    latencyMs: Date.now() - started,
                    reply: res.text.slice(0, 60),
                    model: res.model,
                    endpoint: res.endpoint
                });
            })
            .catch(err => {
                sendResponse({
                    ok: false,
                    latencyMs: Date.now() - started,
                    message: err.message
                });
            });
        return true;
    }

    if (message.type === "SAH_AI_SOLVE") {
        runSolveJob({
            tabId: message.tabId,
            prompt: message.prompt,
            questionCount: message.questionCount,
            autoApply: message.autoApply !== false,
            configOverride: message.configOverride || null
        })
            .then(res => sendResponse(res))
            .catch(err => sendResponse({ ok: false, message: err.message }));
        return true;
    }

    if (message.type === "SAH_AI_GET_JOB") {
        getJobState()
            .then(job => sendResponse({ ok: true, job }))
            .catch(err => sendResponse({ ok: false, message: err.message }));
        return true;
    }

    return false;
});
