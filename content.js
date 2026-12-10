(() => {
    if (window.top !== window.self) {
        return;
    }

    const EVENT_KEY = "__EVT_MSG_DISPATCH__";

    /* =========================
       IN-MEMORY NETWORK DATA STORE
       Lưu trữ danh sách request và hỗ trợ chọn thủ công / tự động
       Hoàn toàn ẩn danh trong Isolated World, không can thiệp DOM
    ========================= */
    const CAPTURED_REQUESTS = [];
    let SELECTION_MODE = "auto"; // "auto" | "manual"
    let SELECTED_REQUEST_ID = null;
    let MEMORY_NETWORK_PAYLOAD = null;
    let LAST_AI_RESULTS = null;

    // Đọc cài đặt đã lưu nếu có
    try {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
            chrome.storage.local.get(["sah_selection_mode", "LAST_AI_RESULTS"], res => {
                if (res) {
                    if (res.sah_selection_mode) {
                        SELECTION_MODE = res.sah_selection_mode;
                        updateActivePayload();
                    }
                    if (res.LAST_AI_RESULTS && Array.isArray(res.LAST_AI_RESULTS)) {
                        LAST_AI_RESULTS = res.LAST_AI_RESULTS;
                        // v1.4: Khôi phục highlight ngay cả sau khi reload trang.
                        schedulePersistentAIHighlight("storage-init");
                    }
                }
            });
        }
    } catch (_) { }

    function updateActivePayload() {
        if (!CAPTURED_REQUESTS.length) {
            return;
        }

        if (SELECTION_MODE === "manual" && SELECTED_REQUEST_ID) {
            const found = CAPTURED_REQUESTS.find(r => r.id === SELECTED_REQUEST_ID);
            if (found) {
                MEMORY_NETWORK_PAYLOAD = found.payload;
                return;
            }
        }

        // Chế độ Tự động: Chọn request có số lượng câu hỏi nhiều nhất
        let best = null;

        for (const req of CAPTURED_REQUESTS) {
            if (!best || (req.questionCount || 0) > (best.questionCount || 0)) {
                best = req;
            }
        }

        if (best) {
            MEMORY_NETWORK_PAYLOAD = best.payload;

            if (SELECTION_MODE === "auto") {
                SELECTED_REQUEST_ID = best.id;
            }
        }
    }

    function addCapturedRequest(payload, meta = {}) {
        if (!payload || typeof payload !== "object") {
            return null;
        }

        const id =
            meta.id ||
            ("req_" +
                Date.now() +
                "_" +
                Math.random().toString(36).substring(2, 6));

        const url = meta.url || "";
        const method = (meta.method || "GET").toUpperCase();
        const timestamp = meta.timestamp || Date.now();

        let count = 0;
        let title = "";

        try {
            const parsed = parseNetworkAssignmentData(payload);

            if (parsed && Array.isArray(parsed.questions)) {
                count = parsed.questions.length;
                title = parsed.title;
            }
        } catch (_) { }

        let cleanPath = url;

        try {
            if (url.startsWith("http://") || url.startsWith("https://")) {
                const u = new URL(url);

                cleanPath =
                    u.pathname +
                    (
                        u.search
                            ? u.search.substring(0, 35) +
                            (u.search.length > 35 ? "..." : "")
                            : ""
                    );
            }
        } catch (_) { }

        if (!title) {
            title = cleanPath
                ? `[${method}] ${cleanPath}`
                : `Gói tin #${CAPTURED_REQUESTS.length + 1}`;
        }

        const reqItem = {
            id: id,
            url: url,
            cleanPath: cleanPath || "[Network Request]",
            method: method,
            timestamp: timestamp,
            payload: payload,
            questionCount: count,
            title: title
        };

        // Tránh request trùng
        const existingIdx = CAPTURED_REQUESTS.findIndex(r =>
            r.url === url &&
            r.questionCount === count &&
            Math.abs(r.timestamp - timestamp) < 3000
        );

        if (existingIdx !== -1) {
            CAPTURED_REQUESTS[existingIdx] = reqItem;
        } else {
            CAPTURED_REQUESTS.unshift(reqItem);

            if (CAPTURED_REQUESTS.length > 30) {
                CAPTURED_REQUESTS.pop();
            }
        }

        updateActivePayload();

        return reqItem;
    }

    window.addEventListener("message", event => {
        try {
            if (event.source !== window) {
                return;
            }

            if (
                event.data &&
                event.data._key === EVENT_KEY &&
                event.data.payload
            ) {
                addCapturedRequest(
                    event.data.payload,
                    event.data.meta
                );
            }
        } catch (_) { }
    });

    /* =========================
       TEXT & HTML HELPERS
    ========================= */

    function cleanText(element) {
        if (!element) {
            return "";
        }

        const clone = element.cloneNode(true);

        clone
            .querySelectorAll("script, style, svg")
            .forEach(el => el.remove());

        return String(clone.textContent || "")
            .replace(/\u00a0/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    function htmlToText(html) {
        if (!html) {
            return "";
        }

        return String(html)
            .replace(/<sup>(.*?)<\/sup>/gi, "^$1")
            .replace(/<sub>(.*?)<\/sub>/gi, "_$1")
            .replace(/<br\s*[\/]?>/gi, "\n")
            .replace(/<\/p>/gi, "\n")
            .replace(/<[^>]+>/g, " ")
            .replace(/&nbsp;/g, " ")
            .replace(/&amp;/g, "&")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&quot;/g, '"')
            .replace(/&#039;/g, "'")
            .replace(/[ \t]+/g, " ")
            .replace(/\n\s*\n+/g, "\n")
            .trim();
    }

    function normalize(value) {
        return String(value ?? "")
            .replace(/\u00a0/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    function getQuestionNumber(questionEl) {
        const text = cleanText(
            questionEl.querySelector(".quetion-number")
        );

        const match = text.match(/Câu\s*(\d+)/i);

        return match
            ? Number(match[1])
            : null;
    }

    /* =========================
       ONLUYEN API HELPER
    ========================= */

    function detectCurrentAssignId() {
        try {
            const url =
                typeof location !== "undefined"
                    ? location.href
                    : "";

            const m =
                url.match(/\/step\/([a-f0-9]{16,32})/i) ||
                url.match(/\/doing\/([a-f0-9]{16,32})/i) ||
                url.match(/\/test\/([a-f0-9]{16,32})/i) ||
                url.match(/\/assignment\/([a-f0-9]{16,32})/i) ||
                url.match(/assignId=([a-f0-9]{16,32})/i);

            if (m) {
                return m[1];
            }
        } catch (_) { }

        return null;
    }

    function getOnluyenAuthHeaders() {
        const headers = {
            "Accept": "application/json, text/plain, */*"
        };

        try {
            for (
                let i = 0;
                i < localStorage.length;
                i++
            ) {
                const key = localStorage.key(i);
                const val = localStorage.getItem(key);

                if (!val) {
                    continue;
                }

                if (typeof val === "string") {
                    if (
                        val.startsWith("ey") &&
                        val.split(".").length === 3
                    ) {
                        headers["Authorization"] =
                            `Bearer ${val}`;

                        break;
                    }

                    if (
                        val.includes('"token":"') ||
                        val.includes('"accessToken":"')
                    ) {
                        const m =
                            val.match(
                                /"(?:accessToken|token)":\s*"([^"]+)"/
                            );

                        if (m && m[1]) {
                            headers["Authorization"] =
                                `Bearer ${m[1]}`;

                            break;
                        }
                    }
                }
            }
        } catch (_) { }

        return headers;
    }

    async function fetchOnluyenAssignment(assignId) {
        if (!assignId) {
            return null;
        }

        const apiUrl =
            `https://api-elb.onluyen.vn/api/school-online/assignment/doing/${assignId}`;

        try {
            const resp = await fetch(
                apiUrl,
                {
                    method: "GET",
                    headers: getOnluyenAuthHeaders(),
                    credentials: "include"
                }
            );

            if (resp.ok) {
                const json = await resp.json();

                if (
                    json &&
                    (json.success || json.data)
                ) {
                    return addCapturedRequest(
                        json,
                        {
                            id: "onluyen_" + assignId,
                            url: apiUrl,
                            method: "GET",
                            timestamp: Date.now()
                        }
                    );
                }
            }
        } catch (_) { }

        return null;
    }

    /* =========================
       NETWORK ASSIGNMENT PARSER
    ========================= */

    function parseNetworkAssignmentData(rawJson) {
        if (!rawJson) {
            return null;
        }

        const rootData =
            rawJson.data &&
                typeof rawJson.data === "object"
                ? rawJson.data
                : rawJson;

        const items =
            Array.isArray(rootData.data)
                ? rootData.data
                : Array.isArray(rootData)
                    ? rootData
                    : null;

        if (!items || !items.length) {
            return null;
        }

        const title =
            rootData.name ||
            rootData.title ||
            (
                typeof document !== "undefined"
                    ? document.title
                    : ""
            ) ||
            "Bài tập";

        const assignId =
            rootData.assignId || "";

        const answerUrlPremade =
            rootData.answerUrlPremade ||
            rootData.preSignedUrlAnswer ||
            "";

        const questions = [];

        let currentSection = "";
        let questionIndex = 1;

        function extractQuestion(
            std,
            sectionText = "",
            materialObj = null
        ) {
            if (
                !std ||
                typeof std !== "object"
            ) {
                return null;
            }

            const langData =
                std.languagesData?.[
                std.currentLang || "vi"
                ] ||
                std.languagesData?.vi ||
                (
                    std.languagesData
                        ? Object.values(
                            std.languagesData
                        )[0]
                        : null
                ) ||
                {};

            const contentHtml =
                langData.content ||
                std.contentHtml ||
                std.content ||
                "";

            const questionText =
                htmlToText(contentHtml);

            const qNum =
                questionIndex++;

            const stepId =
                std.stepId ||
                `q_${qNum}`;

            const stepIndex =
                std.stepIndex ??
                (qNum - 1);

            const maxScore =
                std.maxScore ??
                null;

            const typeAnswer =
                std.typeAnswer ??
                0;

            const baseQ = {
                id: stepId,
                number: qNum,
                stepIndex: stepIndex,
                originalNumber:
                    std.numberQuestion ??
                    qNum,
                section: sectionText,
                material:
                    materialObj
                        ? { ...materialObj }
                        : null,
                question: questionText,
                questionHtml: contentHtml,
                maxScore: maxScore,
                typeAnswer: typeAnswer
            };

            const rawOptions =
                Array.isArray(
                    langData.options
                )
                    ? langData.options
                    : [];

            if (typeAnswer === 0) {
                // Trắc nghiệm 1 đáp án
                const options =
                    rawOptions.map(
                        (opt, idx) => {
                            const key =
                                [
                                    "A",
                                    "B",
                                    "C",
                                    "D",
                                    "E",
                                    "F",
                                    "G",
                                    "H"
                                ][
                                opt.idOption ??
                                idx
                                ] ||
                                String.fromCharCode(
                                    65 + idx
                                );

                            const optText =
                                htmlToText(
                                    opt.content ||
                                    opt.text ||
                                    ""
                                );

                            return {
                                idOption:
                                    opt.idOption ??
                                    idx,
                                key: key,
                                text: optText,
                                html:
                                    opt.content ||
                                    ""
                            };
                        }
                    );

                return {
                    ...baseQ,
                    type:
                        "multiple_choice",
                    typeName:
                        "Trắc nghiệm",
                    options: options
                };
            }

            if (typeAnswer === 1) {
                // Đúng/Sai
                const statements =
                    rawOptions.map(
                        (opt, idx) => {
                            const key =
                                [
                                    "A",
                                    "B",
                                    "C",
                                    "D",
                                    "E",
                                    "F",
                                    "G",
                                    "H"
                                ][
                                opt.idOption ??
                                idx
                                ] ||
                                String.fromCharCode(
                                    65 + idx
                                );

                            const optText =
                                htmlToText(
                                    opt.content ||
                                    opt.text ||
                                    ""
                                );

                            return {
                                idOption:
                                    opt.idOption ??
                                    idx,
                                key: key,
                                text: optText,
                                html:
                                    opt.content ||
                                    ""
                            };
                        }
                    );

                return {
                    ...baseQ,
                    type: "true_false",
                    typeName: "Đúng / Sai",
                    statements:
                        statements
                };
            }

            if (typeAnswer === 5) {
                return {
                    ...baseQ,
                    type: "short_answer",
                    typeName:
                        "Trả lời ngắn",
                    options: []
                };
            }

            const options =
                rawOptions.map(
                    (opt, idx) => ({
                        key:
                            [
                                "A",
                                "B",
                                "C",
                                "D",
                                "E",
                                "F"
                            ][
                            opt.idOption ??
                            idx
                            ] ||
                            String.fromCharCode(
                                65 + idx
                            ),
                        text:
                            htmlToText(
                                opt.content ||
                                opt.text ||
                                ""
                            )
                    })
                );

            return {
                ...baseQ,
                type:
                    options.length > 0
                        ? "multiple_choice"
                        : "short_answer",
                typeName:
                    `Dạng ${typeAnswer}`,
                options: options
            };
        }

        for (const item of items) {
            if (!item) {
                continue;
            }

            // Học liệu
            if (
                item.typeData === 1 &&
                item.dataMaterial
            ) {
                const mat =
                    item.dataMaterial;

                const matHtml =
                    mat.contentHtml ||
                    mat.dataLang?.vi?.contentHtml ||
                    "";

                const cleanMat =
                    htmlToText(matHtml);

                const matTitle =
                    mat.title
                        ? `[${mat.title}]`
                        : "Bài đọc / Học liệu";

                const matObj = {
                    title:
                        mat.title ||
                        "Bài đọc / Thông tin học liệu",
                    content:
                        cleanMat,
                    html:
                        matHtml
                };

                if (
                    Array.isArray(mat.data) &&
                    mat.data.length > 0
                ) {
                    for (
                        const subStd
                        of mat.data
                    ) {
                        const parsedQ =
                            extractQuestion(
                                subStd,
                                matTitle,
                                matObj
                            );

                        if (parsedQ) {
                            questions.push(
                                parsedQ
                            );
                        }
                    }
                }

                continue;
            }

            // Câu hỏi chuẩn
            if (
                (
                    item.typeData === 0 &&
                    item.dataStandard
                ) ||
                item.dataStandard
            ) {
                const parsedQ =
                    extractQuestion(
                        item.dataStandard,
                        currentSection,
                        null
                    );

                if (parsedQ) {
                    questions.push(
                        parsedQ
                    );
                }

                continue;
            }

            // Câu trực tiếp
            if (
                item.languagesData ||
                item.content ||
                item.question
            ) {
                const parsedQ =
                    extractQuestion(
                        item,
                        currentSection,
                        null
                    );

                if (parsedQ) {
                    questions.push(
                        parsedQ
                    );
                }

                continue;
            }
        }

        if (!questions.length) {
            return null;
        }

        return {
            title: title,
            assignId: assignId,
            source: "network",
            sourceLabel:
                "Network (Fetch / XHR)",
            totalQuestion:
                questions.length,
            answerUrlPremade:
                answerUrlPremade,
            preSignedUrlAnswer:
                rootData.preSignedUrlAnswer ||
                "",
            scannedAt:
                new Date().toISOString(),
            url:
                typeof location !== "undefined"
                    ? location.href
                    : "",
            questions: questions
        };
    }

    /* =========================
       DOM MULTIPLE CHOICE
    ========================= */

    function parseMultipleChoice(
        root,
        questionEl
    ) {
        const question =
            cleanText(
                root.querySelector(
                    ".content-question"
                )
            );

        const options = [];

        root
            .querySelectorAll(
                ".options > .option"
            )
            .forEach(optionEl => {
                const key =
                    cleanText(
                        optionEl.querySelector(
                            ".item-answer"
                        )
                    )
                        .replace(/[.)]/g, "")
                        .trim()
                        .toUpperCase();

                const text =
                    cleanText(
                        optionEl.querySelector(
                            ".option-content"
                        )
                    );

                if (key || text) {
                    options.push({
                        key,
                        text
                    });
                }
            });

        return {
            type: "multiple_choice",
            typeName: "Trắc nghiệm",
            question,
            options
        };
    }

    /* =========================
       DOM TRUE / FALSE
    ========================= */

    function parseTrueFalse(
        root,
        questionEl
    ) {
        const question =
            cleanText(
                root.querySelector(
                    ".content-question"
                )
            );

        const statements = [];

        root
            .querySelectorAll(
                ".options > .option"
            )
            .forEach(optionEl => {
                const key =
                    cleanText(
                        optionEl.querySelector(
                            ".item-option"
                        )
                    )
                        .replace(/[.)]/g, "")
                        .trim()
                        .toUpperCase();

                const text =
                    cleanText(
                        optionEl.querySelector(
                            ".option-content"
                        )
                    );

                if (key || text) {
                    statements.push({
                        key,
                        text
                    });
                }
            });

        return {
            type: "true_false",
            typeName: "Đúng / Sai",
            question,
            statements
        };
    }

    /* =========================
       DOM SCAN
    ========================= */

    function scanDOMQuestions() {
        const title =
            cleanText(
                document.querySelector(
                    ".task-name h1"
                )
            ) ||
            document.title ||
            "Bài tập";

        const questions = [];

        document
            .querySelectorAll(
                ".question[id]"
            )
            .forEach(questionEl => {
                const id =
                    questionEl.id;

                const number =
                    getQuestionNumber(
                        questionEl
                    );

                const mcRoot =
                    questionEl.querySelector(
                        "app-docx-question-multiple-choice"
                    );

                const tfRoot =
                    questionEl.querySelector(
                        "app-docx-question-true-false-test"
                    );

                let data;

                if (mcRoot) {
                    data =
                        parseMultipleChoice(
                            mcRoot,
                            questionEl
                        );
                } else if (tfRoot) {
                    data =
                        parseTrueFalse(
                            tfRoot,
                            questionEl
                        );
                } else {
                    return;
                }

                questions.push({
                    id,
                    number,
                    ...data
                });
            });

        questions.sort(
            (a, b) =>
                (a.number || 9999) -
                (b.number || 9999)
        );

        return {
            title,
            source: "dom",
            sourceLabel:
                "Giao diện trang (DOM)",
            url:
                typeof location !== "undefined"
                    ? location.href
                    : "",
            scannedAt:
                new Date().toISOString(),
            totalQuestion:
                questions.length,
            questions
        };
    }

    /* =========================
       NETWORK SCAN
    ========================= */

    function scanNetworkQuestions(
        specificId = null
    ) {
        if (specificId) {
            const found =
                CAPTURED_REQUESTS.find(
                    r => r.id === specificId
                );

            if (
                found &&
                found.payload
            ) {
                return parseNetworkAssignmentData(
                    found.payload
                );
            }
        }

        if (!MEMORY_NETWORK_PAYLOAD) {
            updateActivePayload();
        }

        if (!MEMORY_NETWORK_PAYLOAD) {
            return null;
        }

        return parseNetworkAssignmentData(
            MEMORY_NETWORK_PAYLOAD
        );
    }

    /* =========================
       UNIFIED SCAN
    ========================= */

    function scanQuestions(
        preferNetwork = true
    ) {
        if (preferNetwork) {
            const netData =
                scanNetworkQuestions();

            if (
                netData &&
                netData.questions.length > 0
            ) {
                return netData;
            }
        }

        const domData =
            scanDOMQuestions();

        if (
            domData &&
            domData.questions.length > 0
        ) {
            return domData;
        }

        if (!preferNetwork) {
            const netData =
                scanNetworkQuestions();

            if (
                netData &&
                netData.questions.length > 0
            ) {
                return netData;
            }
        }

        return {
            title:
                document.title ||
                "Bài tập",
            source: "none",
            sourceLabel:
                "Chưa quét được",
            url:
                typeof location !== "undefined"
                    ? location.href
                    : "",
            scannedAt:
                new Date().toISOString(),
            totalQuestion: 0,
            questions: []
        };
    }

    /* =========================
       AI REQUEST DATA
    ========================= */

    function buildAIRequest(data) {
        const formattedQuestions =
            data.questions.map(q => {
                const item = {
                    id: q.id,
                    number: q.number,
                    type: q.type,
                    question: q.question
                };

                if (q.section) {
                    item.section =
                        q.section;
                }

                if (
                    q.options &&
                    q.options.length
                ) {
                    item.options =
                        q.options.map(
                            o => ({
                                key: o.key,
                                text: o.text
                            })
                        );
                }

                if (
                    q.statements &&
                    q.statements.length
                ) {
                    item.statements =
                        q.statements.map(
                            s => ({
                                key: s.key,
                                text: s.text
                            })
                        );
                }

                return item;
            });

        return {
            task:
                "solve_student_questions",
            language: "vi",
            instructions: {
                explain: true,
                short_explanation: true,
                return_json_only: true,
                do_not_skip: true
            },
            questions:
                formattedQuestions
        };
    }

    function buildAIPrompt(data) {
        const request =
            buildAIRequest(data);

        return `
Bạn là trợ lý học tập AI.

Hãy giải chính xác tất cả các câu hỏi dưới đây.

Yêu cầu:
- Trả lời chính xác 100%.
- Với mỗi câu phải có giải thích ngắn ở trường "explanation".
- Phần explanation phải giải thích "Vì sao" để học sinh hiểu rõ bản chất.
- Tuyệt đối không bỏ qua câu hỏi nào.
- Không thêm Markdown giải thích ngoài JSON.
- Không dùng \`\`\`json hoặc bất kỳ ký tự nào ngoài JSON thuần.
- Chỉ trả về JSON hợp lệ duy nhất theo định dạng dưới đây.

CẤU TRÚC ĐÁP ÁN:

1. TRẮC NGHIỆM:
{
  "id": "...",
  "number": 1,
  "answer": "A",
  "explanation": "Vì..."
}

2. ĐÚNG / SAI:
{
  "id": "...",
  "number": 14,
  "answers": {
    "A": true,
    "B": false,
    "C": true,
    "D": false
  },
  "explanation": {
    "A": "Vì...",
    "B": "Vì...",
    "C": "Vì...",
    "D": "Vì..."
  }
}

3. TRẢ LỜI NGẮN:
{
  "id": "...",
  "number": 20,
  "answer": "14",
  "explanation": "Vì..."
}

FORMAT TỔNG:
{
  "answers": [
    ...
  ]
}

DỮ LIỆU CÂU HỎI:
${JSON.stringify(request, null, 2)}
        `.trim();
    }

    /* =========================
       BANNER / SPA HELPERS
    ========================= */

    function ensureFontAwesomeInPage() {
        if (
            !document.querySelector(
                "link[href*='font-awesome']"
            )
        ) {
            const link =
                document.createElement(
                    "link"
                );

            link.rel =
                "stylesheet";

            link.href =
                "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css";

            try {
                document.head.appendChild(
                    link
                );
            } catch (_) { }
        }
    }

    function showOnluyenBanner(
        customText
    ) {
        const text =
            customText ||
            "Đây là kết quả của trí tuệ nhân tạo, hãy kiểm tra kĩ nếu sai! Chúc các em một ngày tốt lành.";

        let iconUrl = "";
        try {
            if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.getURL) {
                iconUrl = chrome.runtime.getURL("icon.png");
            }
        } catch (_) { }

        let banner =
            document.getElementById(
                "sah-ai-disclaimer-banner"
            );

        if (banner) {
            banner.remove();
        }

        banner =
            document.createElement(
                "div"
            );

        banner.id =
            "sah-ai-disclaimer-banner";

        const iconHtml = iconUrl
            ? `<img src="${escapeHtml(iconUrl)}" alt="Student AI Helper" style="width:34px;height:34px;border-radius:5px;border:1px solid #cbd5e1;object-fit:cover;flex-shrink:0;display:block;background:#f0fdfa;" />`
            : `<div style="width:34px;height:34px;border-radius:5px;background:#0d9488;color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;flex-shrink:0;">AI</div>`;

        banner.innerHTML = `
            <div style="display:flex;align-items:flex-start;gap:11px;position:relative;z-index:2;">
                ${iconHtml}

                <div style="flex:1;min-width:0;">
                    <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:3px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span>Trợ Lý AI Nhắc Nhở</span>

                        <span style="font-size:10px;background:#f0fdfa;color:#0f766e;padding:2px 6px;border-radius:5px;border:1px solid #99f6e4;font-weight:600;">
                            Học tập an toàn
                        </span>
                    </div>

                    <div style="font-size:12px;line-height:1.5;color:#334155;">
                        ${escapeHtml(text)}
                    </div>
                </div>

                <button
                    id="sahCloseBannerBtn"
                    style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:5px;color:#64748b;font-size:16px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;line-height:1;flex-shrink:0;"
                    title="Đóng"
                >&times;</button>
            </div>

            <div style="height:2px;background:#0d9488;border-radius:2px;margin-top:10px;"></div>
        `;

        banner.style.cssText = `
            position: fixed !important;
            top: 20px !important;
            left: 50% !important;
            transform: translateX(-50%) translateY(-16px) !important;
            z-index: 2147483647 !important;

            background: #ffffff !important;
            border: 1px solid #cbd5e1 !important;
            border-left: 4px solid #0d9488 !important;
            box-shadow: 0 2px 6px rgba(15, 23, 42, 0.08) !important;
            border-radius: 5px !important;
            padding: 12px 14px 10px !important;
            max-width: 500px !important;
            width: 92% !important;
            box-sizing: border-box !important;
            font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
            color: #0f172a !important;
            opacity: 0 !important;
            transition: opacity .25s ease, transform .25s ease !important;
            pointer-events: auto !important;
        `;

        document.body.appendChild(
            banner
        );

        requestAnimationFrame(() => {
            banner.style.opacity =
                "1";

            banner.style.transform =
                "translateX(-50%) translateY(0)";
        });

        const closeBtn =
            banner.querySelector(
                "#sahCloseBannerBtn"
            );

        if (closeBtn) {
            closeBtn.onclick =
                () => {
                    banner.style.opacity =
                        "0";

                    banner.style.transform =
                        "translateX(-50%) translateY(-16px)";

                    setTimeout(
                        () =>
                            banner.remove(),
                        260
                    );
                };
        }

        setTimeout(
            () => {
                if (
                    banner &&
                    banner.parentNode
                ) {
                    banner.style.opacity =
                        "0";

                    banner.style.transform =
                        "translateX(-50%) translateY(-16px)";

                    setTimeout(
                        () =>
                            banner.remove(),
                        260
                    );
                }
            },
            8000
        );
    }

    /*
     * Hàm này giữ lại cho Đúng/Sai, Input...
     * Riêng A/B/C/D sẽ sử dụng clickExactAnswerLabel()
     * bên dưới.
     */
    function simulateSPAClick(
        targetEl,
        inputEl
    ) {
        if (!targetEl) {
            return;
        }

        try {
            targetEl.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
        } catch (_) { }

        try {
            const origOutline =
                targetEl.style.outline;

            const origTransition =
                targetEl.style.transition;

            targetEl.style.transition =
                "outline 0.2s ease";

            targetEl.style.outline =
                "3px solid #10b981";

            setTimeout(
                () => {
                    targetEl.style.outline =
                        origOutline;

                    targetEl.style.transition =
                        origTransition;
                },
                2000
            );
        } catch (_) { }

        const mouseEvents = [
            "pointerdown",
            "mousedown",
            "focus",
            "pointerup",
            "mouseup"
        ];

        for (
            const evName
            of mouseEvents
        ) {
            try {
                const ev =
                    new MouseEvent(
                        evName,
                        {
                            bubbles: true,
                            cancelable: true,
                            view: window,
                            composed: true
                        }
                    );

                targetEl.dispatchEvent(
                    ev
                );
            } catch (_) { }
        }

        const input =
            inputEl ||
            targetEl.querySelector?.(
                "input[type='checkbox'], input[type='radio']"
            ) ||
            (
                targetEl.tagName ===
                    "INPUT"
                    ? targetEl
                    : null
            );

        if (input) {
            try {
                const proto =
                    window
                        .HTMLInputElement
                        .prototype;

                const setter =
                    Object
                        .getOwnPropertyDescriptor(
                            proto,
                            "checked"
                        )
                        ?.set;

                if (setter) {
                    setter.call(
                        input,
                        true
                    );
                } else {
                    input.checked =
                        true;
                }
            } catch (_) {
                input.checked =
                    true;
            }

            try {
                input.dispatchEvent(
                    new Event(
                        "input",
                        {
                            bubbles: true,
                            composed: true
                        }
                    )
                );

                input.dispatchEvent(
                    new Event(
                        "change",
                        {
                            bubbles: true,
                            composed: true
                        }
                    )
                );
            } catch (_) { }
        }

        /*
         * CHỈ CLICK MỘT LẦN.
         * Tránh dispatch click + .click() gây double click.
         */
        try {
            targetEl.click();
        } catch (_) {
            try {
                targetEl.dispatchEvent(
                    new MouseEvent(
                        "click",
                        {
                            bubbles: true,
                            cancelable: true,
                            view: window,
                            composed: true
                        }
                    )
                );
            } catch (_) { }
        }
    }

    function simulateSPAInput(
        inputEl,
        value
    ) {
        if (!inputEl) {
            return;
        }

        try {
            inputEl.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });

            inputEl.focus();
        } catch (_) { }

        try {
            const isTextArea =
                inputEl instanceof
                HTMLTextAreaElement;

            const proto =
                isTextArea
                    ? window
                        .HTMLTextAreaElement
                        .prototype
                    : window
                        .HTMLInputElement
                        .prototype;

            const setter =
                Object
                    .getOwnPropertyDescriptor(
                        proto,
                        "value"
                    )
                    ?.set;

            if (setter) {
                setter.call(
                    inputEl,
                    value
                );
            } else {
                inputEl.value =
                    value;
            }
        } catch (_) {
            inputEl.value =
                value;
        }

        [
            "keydown",
            "keypress",
            "input",
            "keyup",
            "change",
            "blur"
        ].forEach(type => {
            try {
                inputEl.dispatchEvent(
                    new Event(
                        type,
                        {
                            bubbles: true,
                            composed: true
                        }
                    )
                );
            } catch (_) { }
        });
    }

    /* =========================
       CURRENT STEP DETECT
    ========================= */

    function detectCurrentStepQuestion() {
        const stepContainer =
            document.querySelector(
                "#test-step-question, " +
                ".test-step-question, " +
                "app-test-school-step-data-regular, " +
                "app-test-school-question-option, " +
                ".step-content"
            );

        if (!stepContainer) {
            return null;
        }

        let number = null;

        const numEl =
            stepContainer.querySelector(
                ".question-info .num, #step .num, .num"
            );

        if (numEl) {
            const m =
                numEl.textContent.match(
                    /(?:Câu|Question)\s*[:.]?\s*(\d+)/i
                );

            if (m) {
                number =
                    parseInt(
                        m[1],
                        10
                    );
            }
        }

        let hashId = null;

        const idSpan =
            stepContainer.querySelector(
                ".question-info .num span, .num span"
            );

        if (idSpan) {
            hashId =
                idSpan.textContent
                    .replace(
                        /[^0-9a-zA-Z]/g,
                        ""
                    )
                    .trim();
        }

        const nameEl =
            stepContainer.querySelector(
                ".question-name, .question-text .fadein"
            );

        const text =
            cleanText(nameEl);

        return {
            container:
                stepContainer,
            number:
                number,
            hashId:
                hashId,
            text:
                text
        };
    }

    function findMatchingResult(
        stepInfo,
        results
    ) {
        if (
            !Array.isArray(results) ||
            !results.length
        ) {
            return null;
        }

        if (
            stepInfo.number !== null &&
            stepInfo.number !== undefined
        ) {
            const byNum =
                results.find(
                    r =>
                        Number(r.number) ===
                        Number(stepInfo.number)
                );

            if (byNum) {
                return byNum;
            }
        }

        if (stepInfo.hashId) {
            const byId =
                results.find(
                    r =>
                        r.id &&
                        (
                            String(r.id) ===
                            stepInfo.hashId ||
                            String(r.id).includes(
                                stepInfo.hashId
                            )
                        )
                );

            if (byId) {
                return byId;
            }
        }

        if (
            stepInfo.text &&
            stepInfo.text.length > 10
        ) {
            const cleanStep =
                normalize(
                    stepInfo.text
                )
                    .toLowerCase()
                    .replace(
                        /[^a-z0-9a-zà-ỹ]/gi,
                        ""
                    );

            for (const r of results) {
                const qText =
                    normalize(
                        r.question ||
                        ""
                    )
                        .toLowerCase()
                        .replace(
                            /[^a-z0-9a-zà-ỹ]/gi,
                            ""
                        );

                if (
                    qText &&
                    (
                        cleanStep.includes(
                            qText.slice(
                                0,
                                30
                            )
                        ) ||
                        qText.includes(
                            cleanStep.slice(
                                0,
                                30
                            )
                        )
                    )
                ) {
                    return r;
                }
            }
        }

        return null;
    }

    /* =========================
       AI HIGHLIGHT VÀNG
    ========================= */

    function ensureAIHighlightStyles() {
        if (
            document.getElementById(
                "sah-ai-highlight-style"
            )
        ) {
            return;
        }

        const style =
            document.createElement(
                "style"
            );

        style.id =
            "sah-ai-highlight-style";

        style.textContent = `
            .sah-ai-selected {
                background:
                    #fff3a3
                    !important;

                border:
                    2px solid
                    #eab308
                    !important;

                box-shadow:
                    0 0 0 3px
                    rgba(
                        234,
                        179,
                        8,
                        .16
                    )
                    !important;

                border-radius:
                    6px
                    !important;

                transition:
                    background .18s ease,
                    border-color .18s ease,
                    box-shadow .18s ease
                    !important;
            }

            .sah-ai-selected .item-answer,
            .sah-ai-selected.item-answer {
                background:
                    #facc15
                    !important;

                color:
                    #3f2d00
                    !important;

                border-color:
                    #eab308
                    !important;

                font-weight:
                    800
                    !important;
            }

            .sah-ai-answer-btn {
                background:
                    #facc15
                    !important;

                color:
                    #3f2d00
                    !important;

                border:
                    2px solid
                    #eab308
                    !important;

                box-shadow:
                    0 0 0 3px
                    rgba(
                        234,
                        179,
                        8,
                        .14
                    )
                    !important;

                font-weight:
                    800
                    !important;
            }

            input.sah-ai-selected,
            textarea.sah-ai-selected {
                background:
                    #fff8c5
                    !important;
            }
        `;

        (
            document.head ||
            document.documentElement
        ).appendChild(style);
    }

    function clearAIHighlight(root) {
        if (!root) {
            return;
        }

        root
            .querySelectorAll(
                ".sah-ai-selected"
            )
            .forEach(el =>
                el.classList.remove(
                    "sah-ai-selected"
                )
            );

        root
            .querySelectorAll(
                ".sah-ai-answer-btn"
            )
            .forEach(el =>
                el.classList.remove(
                    "sah-ai-answer-btn"
                )
            );
    }

    function highlightAIChoice(
        el,
        container = null
    ) {
        if (!el) {
            return;
        }

        ensureAIHighlightStyles();

        if (container) {
            clearAIHighlight(
                container
            );
        }

        el.classList.add(
            "sah-ai-selected"
        );

        try {
            el.scrollIntoView({
                block: "nearest",
                behavior: "smooth"
            });
        } catch (_) { }
    }

    /* ==========================================================
       QUAN TRỌNG:
       CLICK CHÍNH XÁC VÀO SPAN .item-answer CHỨ KHÔNG .option
    ========================================================== */

    function clickExactAnswerLabel(
        targetEl
    ) {
        if (!targetEl) {
            return false;
        }

        try {
            targetEl.scrollIntoView({
                behavior: "smooth",
                block: "center"
            });
        } catch (_) { }

        try {
            targetEl.dispatchEvent(
                new PointerEvent(
                    "pointerdown",
                    {
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                        pointerType: "mouse",
                        isPrimary: true
                    }
                )
            );
        } catch (_) { }

        try {
            targetEl.dispatchEvent(
                new MouseEvent(
                    "mousedown",
                    {
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                        view: window
                    }
                )
            );
        } catch (_) { }

        try {
            targetEl.dispatchEvent(
                new PointerEvent(
                    "pointerup",
                    {
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                        pointerType: "mouse",
                        isPrimary: true
                    }
                )
            );
        } catch (_) { }

        try {
            targetEl.dispatchEvent(
                new MouseEvent(
                    "mouseup",
                    {
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                        view: window
                    }
                )
            );
        } catch (_) { }

        /*
         * QUAN TRỌNG:
         * .click() trực tiếp lên span.item-answer.
         * Không click vào div.option cha.
         */
        try {
            targetEl.click();

            return true;
        } catch (_) {
            try {
                targetEl.dispatchEvent(
                    new MouseEvent(
                        "click",
                        {
                            bubbles: true,
                            cancelable: true,
                            composed: true,
                            view: window
                        }
                    )
                );

                return true;
            } catch (_) { }
        }

        return false;
    }

    /* =========================
       APPLY MULTIPLE CHOICE
    ========================= */

    function applyMultipleChoice(
        questionEl,
        result
    ) {
        const answerRaw =
            String(
                result.answer ||
                ""
            ).trim();

        /*
         * AI có thể trả:
         * C
         * C.
         * C)
         * C:
         *
         * Đều chuẩn hóa thành C
         */
        const answerLetter =
            answerRaw
                .toUpperCase()
                .replace(
                    /[.):]/g,
                    ""
                )
                .trim();

        const answerNorm =
            normalize(
                answerRaw
            ).toLowerCase();

        if (
            !answerLetter &&
            !answerNorm
        ) {
            return false;
        }

        const options =
            questionEl.querySelectorAll(
                "app-docx-question-multiple-choice .options > .option, " +
                ".question-option, " +
                ".options > .option"
            );

        if (!options.length) {
            return false;
        }

        let targetOption = null;
        let targetAnswerEl = null;

        /*
         * 1. Tìm chính xác A/B/C/D
         */
        for (const optionEl of options) {
            const labelEl =
                optionEl.querySelector(
                    ".item-answer, .question-option-label"
                );

            if (!labelEl) {
                continue;
            }

            const key =
                cleanText(labelEl)
                    .replace(
                        /[.):]/g,
                        ""
                    )
                    .trim()
                    .toUpperCase();

            if (
                key &&
                key === answerLetter
            ) {
                targetOption =
                    optionEl;

                /*
                 * Đây mới là element cần click.
                 * Ví dụ:
                 *
                 * <span class="item-answer">C</span>
                 */
                targetAnswerEl =
                    labelEl;

                break;
            }
        }

        /*
         * 2. AI trả text đáp án thay vì chữ cái
         */
        if (
            !targetOption &&
            answerNorm
        ) {
            for (
                const optionEl
                of options
            ) {
                const contentEl =
                    optionEl.querySelector(
                        ".option-content, " +
                        ".question-option-content, " +
                        ".content, " +
                        ".item-text"
                    );

                if (!contentEl) {
                    continue;
                }

                const text =
                    normalize(
                        cleanText(
                            contentEl
                        )
                    ).toLowerCase();

                if (
                    text &&
                    (
                        text ===
                        answerNorm ||
                        answerNorm.includes(
                            text
                        ) ||
                        text.includes(
                            answerNorm
                        )
                    )
                ) {
                    targetOption =
                        optionEl;

                    targetAnswerEl =
                        optionEl.querySelector(
                            ".item-answer, " +
                            ".question-option-label"
                        );

                    break;
                }
            }
        }

        /*
         * 3. Fallback index:
         *
         * A = 0
         * B = 1
         * C = 2
         * D = 3
         */
        if (
            !targetOption &&
            /^[A-Z]$/.test(
                answerLetter
            )
        ) {
            const idx =
                answerLetter
                    .charCodeAt(0) -
                65;

            if (
                idx >= 0 &&
                idx < options.length
            ) {
                targetOption =
                    options[idx];

                targetAnswerEl =
                    targetOption.querySelector(
                        ".item-answer, " +
                        ".question-option-label"
                    );
            }
        }

        if (!targetOption) {
            return false;
        }

        /*
         * KHÔNG:
         *
         * targetOption.click()
         *
         * MÀ:
         *
         * targetOption
         *   .querySelector(".item-answer")
         *   .click()
         */
        const clickTarget =
            targetAnswerEl ||
            targetOption.querySelector(
                ".item-answer, " +
                ".question-option-label"
            ) ||
            targetOption;

        /*
         * Highlight vàng parent option
         */
        highlightAIChoice(
            targetOption,
            questionEl
        );

        /*
         * Highlight chữ A/B/C/D
         */
        try {
            clickTarget.classList.add(
                "sah-ai-answer-btn"
            );
        } catch (_) { }

        /*
         * Click chính xác chữ C chẳng hạn
         */
        return clickExactAnswerLabel(
            clickTarget
        );
    }

    /* =========================
       APPLY TRUE / FALSE
    ========================= */

    function toBooleanAnswer(value) {
        if (
            value === true ||
            value === false
        ) {
            return value;
        }

        const text =
            normalize(value)
                .toLowerCase();

        if (
            [
                "true",
                "đúng",
                "dung",
                "1"
            ].includes(text)
        ) {
            return true;
        }

        if (
            [
                "false",
                "sai",
                "0"
            ].includes(text)
        ) {
            return false;
        }

        return null;
    }

    function applyTrueFalse(
        questionEl,
        result
    ) {
        const answers =
            result.answers || {};

        let applied = 0;

        const statements =
            questionEl.querySelectorAll(
                ".options > .option, " +
                "app-docx-question-true-false-test .options > .option, " +
                ".row-statement, " +
                "tr.statement-row"
            );

        statements.forEach(
            statementEl => {
                const keyEl =
                    statementEl.querySelector(
                        ".question-option-label, " +
                        ".item-option, " +
                        ".statement-label"
                    );

                const key =
                    cleanText(keyEl)
                        .replace(
                            /[.):]/g,
                            ""
                        )
                        .trim()
                        .toUpperCase();

                const wanted =
                    toBooleanAnswer(
                        answers[key]
                    );

                if (wanted === null) {
                    return;
                }

                const answerButtons =
                    statementEl.querySelectorAll(
                        ".answer .item-answer, " +
                        "button, " +
                        ".cursor-pointer, " +
                        "input[type='radio']"
                    );

                for (
                    const answerButton
                    of answerButtons
                ) {
                    const text =
                        cleanText(
                            answerButton
                        ).toLowerCase();

                    const isTrue =
                        text.includes(
                            "đúng"
                        ) ||
                        text.includes(
                            "true"
                        );

                    const isFalse =
                        text.includes(
                            "sai"
                        ) ||
                        text.includes(
                            "false"
                        );

                    if (
                        wanted === true &&
                        isTrue
                    ) {
                        simulateSPAClick(
                            answerButton
                        );

                        ensureAIHighlightStyles();

                        statementEl
                            .querySelectorAll(
                                ".sah-ai-answer-btn"
                            )
                            .forEach(el =>
                                el.classList.remove(
                                    "sah-ai-answer-btn"
                                )
                            );

                        statementEl
                            .classList.add(
                                "sah-ai-selected"
                            );

                        answerButton
                            .classList.add(
                                "sah-ai-answer-btn"
                            );

                        applied++;

                        break;
                    }

                    if (
                        wanted === false &&
                        isFalse
                    ) {
                        simulateSPAClick(
                            answerButton
                        );

                        ensureAIHighlightStyles();

                        statementEl
                            .querySelectorAll(
                                ".sah-ai-answer-btn"
                            )
                            .forEach(el =>
                                el.classList.remove(
                                    "sah-ai-answer-btn"
                                )
                            );

                        statementEl
                            .classList.add(
                                "sah-ai-selected"
                            );

                        answerButton
                            .classList.add(
                                "sah-ai-answer-btn"
                            );

                        applied++;

                        break;
                    }
                }
            }
        );

        return applied > 0;
    }

    /* =========================
       APPLY SHORT ANSWER
    ========================= */

    function applyShortAnswer(
        questionEl,
        result
    ) {
        const answer =
            normalize(
                result.answer
            );

        if (!answer) {
            return false;
        }

        const input =
            questionEl.querySelector(
                "input[type='text'], " +
                "input:not([type]), " +
                "textarea, " +
                ".short-answer-input"
            );

        if (!input) {
            return false;
        }

        simulateSPAInput(
            input,
            answer
        );

        highlightAIChoice(
            input,
            questionEl
        );

        return true;
    }

    /* =========================
       APPLY AI RESULTS
    ========================= */

    async function applyAnswers(
        results
    ) {
        if (
            !Array.isArray(results) ||
            !results.length
        ) {
            return {
                count: 0,
                message:
                    "Không có danh sách đáp án để áp dụng.",
                ok: false
            };
        }

        LAST_AI_RESULTS =
            results;

        try {
            if (
                typeof chrome !==
                "undefined" &&
                chrome.storage &&
                chrome.storage.local
            ) {
                chrome.storage.local.set({
                    LAST_AI_RESULTS:
                        results
                });
            }
        } catch (_) { }

        showOnluyenBanner(
            "Đây là kết quả của trí tuệ nhân tạo, hãy kiểm tra kĩ nếu sai! Chúc các em một ngày tốt lành."
        );

        let appliedCount = 0;
        let appliedDetail = null;

        /*
         * Trang từng câu
         */
        const stepInfo =
            detectCurrentStepQuestion();

        if (stepInfo) {
            const matchedResult =
                findMatchingResult(
                    stepInfo,
                    results
                );

            if (matchedResult) {
                let success = false;

                if (
                    stepInfo.container.querySelector(
                        ".question-option, " +
                        "app-docx-question-multiple-choice"
                    )
                ) {
                    success =
                        applyMultipleChoice(
                            stepInfo.container,
                            matchedResult
                        );
                } else if (
                    stepInfo.container.querySelector(
                        "app-docx-question-true-false-test, " +
                        ".options > .option"
                    )
                ) {
                    success =
                        applyTrueFalse(
                            stepInfo.container,
                            matchedResult
                        );
                } else if (
                    stepInfo.container.querySelector(
                        "input, textarea"
                    )
                ) {
                    success =
                        applyShortAnswer(
                            stepInfo.container,
                            matchedResult
                        );
                }

                if (success) {
                    appliedCount = 1;

                    appliedDetail = {
                        type: "step",
                        number:
                            stepInfo.number ||
                            matchedResult.number,
                        answer:
                            matchedResult.answer ||
                            (
                                matchedResult.answers
                                    ? JSON.stringify(
                                        matchedResult.answers
                                    )
                                    : ""
                            )
                    };

                    return {
                        count: 1,
                        detail:
                            appliedDetail,
                        ok: true
                    };
                }
            }
        }

        /*
         * Trang hiển thị nhiều câu
         */
        for (const result of results) {
            let questionEl = null;

            if (result.id) {
                try {
                    questionEl =
                        document
                            .getElementById(
                                result.id
                            );
                } catch (_) { }
            }

            if (
                !questionEl &&
                result.number
            ) {
                const all =
                    document.querySelectorAll(
                        ".question[id], " +
                        ".question-container, " +
                        ".step-content"
                    );

                for (const el of all) {
                    if (
                        getQuestionNumber(el) ===
                        Number(
                            result.number
                        )
                    ) {
                        questionEl = el;
                        break;
                    }
                }
            }

            if (!questionEl) {
                continue;
            }

            let ok = false;

            if (
                questionEl.querySelector(
                    ".question-option, " +
                    "app-docx-question-multiple-choice"
                )
            ) {
                ok =
                    applyMultipleChoice(
                        questionEl,
                        result
                    );
            } else if (
                questionEl.querySelector(
                    "app-docx-question-true-false-test, " +
                    ".options > .option"
                )
            ) {
                ok =
                    applyTrueFalse(
                        questionEl,
                        result
                    );
            } else if (
                questionEl.querySelector(
                    "input, textarea"
                )
            ) {
                ok =
                    applyShortAnswer(
                        questionEl,
                        result
                    );
            }

            if (ok) {
                appliedCount++;
            }

            await sleep(200);
        }

        return {
            count:
                appliedCount,
            ok:
                appliedCount > 0
        };
    }

    function sleep(ms) {
        return new Promise(
            resolve =>
                setTimeout(
                    resolve,
                    ms
                )
        );
    }

    /* =========================
       ESCAPE HELPERS
    ========================= */

    function escapeHtml(value) {
        return String(
            value ??
            ""
        )
            .replaceAll(
                "&",
                "&amp;"
            )
            .replaceAll(
                "<",
                "&lt;"
            )
            .replaceAll(
                ">",
                "&gt;"
            )
            .replaceAll(
                '"',
                "&quot;"
            )
            .replaceAll(
                "'",
                "&#039;"
            );
    }

    function safeScriptJson(data) {
        return JSON.stringify(
            data
        )
            .replace(
                /</g,
                "\\u003c"
            )
            .replace(
                />/g,
                "\\u003e"
            )
            .replace(
                /&/g,
                "\\u0026"
            )
            .replace(
                /\u2028/g,
                "\\u2028"
            )
            .replace(
                /\u2029/g,
                "\\u2029"
            );
    }

    function parseAIJSON(raw) {
        let text =
            String(raw || "")
                .trim();

        text =
            text
                .replace(
                    /^```json\s*/i,
                    ""
                )
                .replace(
                    /^```\s*/i,
                    ""
                )
                .replace(
                    /\s*```$/,
                    ""
                )
                .trim();

        const parsed =
            JSON.parse(text);

        if (
            Array.isArray(parsed)
        ) {
            return parsed;
        }

        if (
            Array.isArray(
                parsed.answers
            )
        ) {
            return parsed.answers;
        }

        throw new Error(
            "JSON phải có mảng answers hoặc danh sách kết quả."
        );
    }

    /* =========================
       VIEWER HELPERS
    ========================= */

    function findResult(
        question,
        results = []
    ) {
        if (
            !Array.isArray(results) ||
            !results.length
        ) {
            return null;
        }

        return results.find(
            item =>
                (
                    item.id &&
                    String(item.id) ===
                    String(question.id)
                ) ||
                (
                    item.number &&
                    Number(item.number) ===
                    Number(question.number)
                )
        );
    }

    function renderMultipleChoiceHTML(
        question,
        result
    ) {
        const selectedAnswer =
            result
                ? String(
                    result.answer ||
                    ""
                )
                    .toUpperCase()
                    .trim()
                : "";

        const optionsHtml =
            (
                question.options ||
                []
            )
                .map(option => {
                    const isSelected =
                        selectedAnswer &&
                        option.key ===
                        selectedAnswer;

                    return `
                    <div class="option ${isSelected ? "is-correct" : ""}">
                        <div class="option-key">
                            ${escapeHtml(option.key)}.
                        </div>

                        <div class="option-text">
                            ${escapeHtml(option.text || option.html || "")}
                        </div>

                        ${isSelected
                            ? `
                                    <div class="option-badge">
                                        <i class="fa-solid fa-check"></i>
                                        Đáp án AI
                                    </div>
                                `
                            : ""
                        }
                    </div>
                `;
                })
                .join("");

        let answerHtml = "";

        if (result) {
            answerHtml = `
                <div class="answer-box">
                    <div class="answer-title">
                        <i class="fa-solid fa-circle-check"></i>
                        Đáp án đề xuất:
                        <span class="answer-value">
                            ${escapeHtml(result.answer || "?")}
                        </span>
                    </div>

                    <div class="explain-title">
                        <i class="fa-regular fa-lightbulb"></i>
                        Giải thích vì sao:
                    </div>

                    <div class="explain">
                        ${escapeHtml(
                result.explanation ||
                "AI chưa cung cấp giải thích."
            )}
                    </div>
                </div>
            `;
        }

        return `
            <div
                class="card ${result ? "has-answer" : ""}"
                id="card_q_${escapeHtml(question.number)}"
            >
                <div class="question-top">
                    <div class="question-title-row">
                        <span class="question-number">
                            Câu ${escapeHtml(question.number)}
                        </span>

                        <span class="question-type">
                            ${escapeHtml(question.typeName || "Trắc nghiệm")}
                        </span>
                    </div>

                    <button
                        class="btn-copy-q"
                        data-q-num="${escapeHtml(question.number)}"
                        title="Copy riêng câu này để hỏi AI"
                    >
                        <i class="fa-regular fa-copy"></i>
                        Copy
                    </button>
                </div>

                <div class="question-text">
                    ${escapeHtml(question.question)}
                </div>

                <div class="options-container">
                    ${optionsHtml}
                </div>

                ${answerHtml}
            </div>
        `;
    }

    function renderTrueFalseHTML(
        question,
        result
    ) {
        const answers =
            result?.answers ||
            {};

        const explanations =
            result?.explanation ||
            {};

        const statementsHtml =
            (
                question.statements ||
                []
            )
                .map(item => {
                    let badgeHtml =
                        "";

                    let explainText =
                        "";

                    if (
                        result &&
                        answers
                    ) {
                        const val =
                            answers[item.key];

                        if (
                            val === true ||
                            String(val).toLowerCase() ===
                            "true" ||
                            String(val).toLowerCase() ===
                            "đúng"
                        ) {
                            badgeHtml = `
                            <span class="tf-badge tf-true">
                                <i class="fa-solid fa-check"></i>
                                ĐÚNG
                            </span>
                        `;
                        } else if (
                            val === false ||
                            String(val).toLowerCase() ===
                            "false" ||
                            String(val).toLowerCase() ===
                            "sai"
                        ) {
                            badgeHtml = `
                            <span class="tf-badge tf-false">
                                <i class="fa-solid fa-xmark"></i>
                                SAI
                            </span>
                        `;
                        }

                        if (
                            typeof explanations ===
                            "object" &&
                            explanations[
                            item.key
                            ]
                        ) {
                            explainText = `
                            <div class="tf-explain">
                                ↳ ${escapeHtml(explanations[item.key])}
                            </div>
                        `;
                        }
                    }

                    return `
                    <div class="tf-item">
                        <div class="tf-main">
                            <div class="tf-left">
                                <span class="tf-key">
                                    ${escapeHtml(item.key)}.
                                </span>

                                <span class="tf-text">
                                    ${escapeHtml(item.text)}
                                </span>
                            </div>

                            ${badgeHtml}
                        </div>

                        ${explainText}
                    </div>
                `;
                })
                .join("");

        let generalAnswerHtml =
            "";

        if (
            result &&
            typeof result.explanation ===
            "string" &&
            result.explanation
        ) {
            generalAnswerHtml = `
                <div class="answer-box">
                    <div class="explain-title">
                        <i class="fa-regular fa-lightbulb"></i>
                        Giải thích chung:
                    </div>

                    <div class="explain">
                        ${escapeHtml(result.explanation)}
                    </div>
                </div>
            `;
        }

        return `
            <div
                class="card ${result ? "has-answer" : ""}"
                id="card_q_${escapeHtml(question.number)}"
            >
                <div class="question-top">
                    <div class="question-title-row">
                        <span class="question-number">
                            Câu ${escapeHtml(question.number)}
                        </span>

                        <span class="question-type">
                            ${escapeHtml(question.typeName || "Đúng / Sai")}
                        </span>
                    </div>

                    <button
                        class="btn-copy-q"
                        data-q-num="${escapeHtml(question.number)}"
                        title="Copy riêng câu này để hỏi AI"
                    >
                        <i class="fa-regular fa-copy"></i>
                        Copy
                    </button>
                </div>

                <div class="question-text">
                    ${escapeHtml(question.question)}
                </div>

                <div class="tf-container">
                    ${statementsHtml}
                </div>

                ${generalAnswerHtml}
            </div>
        `;
    }

    function renderShortAnswerHTML(
        question,
        result
    ) {
        let answerHtml = "";

        if (result) {
            answerHtml = `
                <div class="answer-box">
                    <div class="answer-title">
                        <i class="fa-solid fa-circle-check"></i>
                        Đáp án điền:
                        <span class="answer-value">
                            ${escapeHtml(result.answer || "?")}
                        </span>
                    </div>

                    <div class="explain-title">
                        <i class="fa-regular fa-lightbulb"></i>
                        Giải thích:
                    </div>

                    <div class="explain">
                        ${escapeHtml(
                result.explanation ||
                "AI chưa cung cấp giải thích."
            )}
                    </div>
                </div>
            `;
        }

        return `
            <div
                class="card ${result ? "has-answer" : ""}"
                id="card_q_${escapeHtml(question.number)}"
            >
                <div class="question-top">
                    <div class="question-title-row">
                        <span class="question-number">
                            Câu ${escapeHtml(question.number)}
                        </span>

                        <span class="question-type">
                            ${escapeHtml(question.typeName || "Trả lời ngắn")}
                        </span>
                    </div>

                    <button
                        class="btn-copy-q"
                        data-q-num="${escapeHtml(question.number)}"
                        title="Copy riêng câu này để hỏi AI"
                    >
                        <i class="fa-regular fa-copy"></i>
                        Copy
                    </button>
                </div>

                <div class="question-text">
                    ${escapeHtml(question.question)}
                </div>

                <div class="short-answer-box">
                    <i class="fa-solid fa-pen-to-square"></i>
                    <em>Ô nhập điền đáp án bài thi</em>
                </div>

                ${answerHtml}
            </div>
        `;
    }

    function buildQuestionsHTML(
        questions,
        results = []
    ) {
        if (
            !Array.isArray(questions) ||
            !questions.length
        ) {
            return `
                <div class="empty-notice">
                    <div style="font-size:32px;margin-bottom:8px;color:#94a3b8;">
                        <i class="fa-solid fa-box-open"></i>
                    </div>

                    <strong>
                        Chưa có dữ liệu câu hỏi.
                    </strong>
                </div>
            `;
        }

        let html = "";
        let lastMaterialKey = "";
        let lastSection = "";

        questions.forEach(
            question => {
                if (
                    question.material &&
                    question.material.content
                ) {
                    const matKey =
                        question.material.content.slice(
                            0,
                            100
                        );

                    if (
                        matKey !==
                        lastMaterialKey
                    ) {
                        lastMaterialKey =
                            matKey;

                        lastSection =
                            "";

                        html += `
                            <div class="reading-material-card">
                                <div class="reading-material-header">
                                    <span class="reading-icon">
                                        <i class="fa-solid fa-book-open"></i>
                                    </span>

                                    <span class="reading-badge">
                                        HỌC LIỆU / BÀI ĐỌC DÙNG CHUNG
                                    </span>

                                    <span class="reading-title">
                                        ${escapeHtml(question.material.title || "")}
                                    </span>
                                </div>

                                <div class="reading-material-content">
                                    ${escapeHtml(question.material.content)}
                                </div>
                            </div>
                        `;
                    }
                } else if (
                    question.section &&
                    question.section !==
                    lastSection
                ) {
                    lastSection =
                        question.section;

                    lastMaterialKey =
                        "";

                    html += `
                        <div class="section-divider">
                            ${escapeHtml(question.section)}
                        </div>
                    `;
                }

                const result =
                    findResult(
                        question,
                        results
                    );

                if (
                    question.type ===
                    "true_false" ||
                    question.typeAnswer ===
                    1
                ) {
                    html +=
                        renderTrueFalseHTML(
                            question,
                            result
                        );
                } else if (
                    question.type ===
                    "short_answer" ||
                    question.typeAnswer ===
                    5
                ) {
                    html +=
                        renderShortAnswerHTML(
                            question,
                            result
                        );
                } else {
                    html +=
                        renderMultipleChoiceHTML(
                            question,
                            result
                        );
                }
            }
        );

        return html;
    }

    /* =========================
       VIEWER HTML
    ========================= */

    function buildViewerHTML(
        data,
        prompt
    ) {
        const dataJSON =
            safeScriptJson(data);

        const promptJSON =
            safeScriptJson(prompt);

        const preRenderedQuestions =
            buildQuestionsHTML(
                data.questions,
                []
            );

        const requestOptionsHtml =
            CAPTURED_REQUESTS
                .map(r => {
                    const isSel =
                        r.id ===
                            SELECTED_REQUEST_ID
                            ? "selected"
                            : "";

                    return `
                        <option
                            value="${escapeHtml(r.id)}"
                            ${isSel}
                        >
                            [${r.questionCount} câu]
                            ${escapeHtml(r.cleanPath || r.title)}
                        </option>
                    `;
                })
                .join("");

        return `<!DOCTYPE html>
<html lang="vi">
<head>

<meta charset="UTF-8">

<meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
>

<title>
${escapeHtml(data.title)} - Trợ lý AI
</title>

<link
    rel="stylesheet"
    href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css"
>

<style>

* {
    box-sizing:
        border-box;
}

html {
    scroll-behavior:
        smooth;
}

body {
    margin: 0;
    background: #f4f6fa;
    color: #182033;

    font-family:
        Inter,
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        Roboto,
        Helvetica,
        Arial,
        sans-serif;
}

.header {
    position:
        sticky;

    top: 0;

    z-index:
        30;

    display:
        flex;

    align-items:
        center;

    justify-content:
        space-between;

    gap:
        12px;

    padding:
        12px 18px;

    background:
        rgba(
            255,
            255,
            255,
            .97
        );

    border-bottom:
        1px solid
        #e3e7ef;

    backdrop-filter:
        blur(12px);

    box-shadow:
        0 2px 8px
        rgba(
            0,
            0,
            0,
            .03
        );
}

.header-left {
    min-width:
        0;

    flex:
        1;
}

.title {
    overflow:
        hidden;

    font-size:
        15px;

    font-weight:
        700;

    text-overflow:
        ellipsis;

    white-space:
        nowrap;

    color:
        #1e293b;
}

.subtitle {
    margin-top:
        3px;

    color:
        #64748b;

    font-size:
        11px;
}

.subtitle strong {
    color:
        #405189;
}

.badges {
    display:
        flex;

    gap:
        6px;

    flex-shrink:
        0;
}

.badge {
    padding:
        5px 10px;

    background:
        #eef1ff;

    color:
        #405189;

    border-radius:
        5px;

    font-size:
        11px;

    font-weight:
        700;
}

.badge-network {
    background:
        #e8f8f0;

    color:
        #0d8a56;
}

.container {
    width:
        100%;

    max-width:
        900px;

    margin:
        0 auto;

    padding:
        18px;
}

.toolbar {
    display:
        grid;

    grid-template-columns:
        repeat(
            3,
            minmax(
                0,
                1fr
            )
        );

    gap:
        8px;

    margin-bottom:
        14px;
}

button {
    display:
        inline-flex;

    align-items:
        center;

    justify-content:
        center;

    gap:
        7px;

    padding:
        10px 12px;

    background:
        white;

    color:
        #263248;

    border:
        1px solid
        #dce1ea;

    border-radius:
        6px;

    cursor:
        pointer;

    font-size:
        12px;

    font-weight:
        600;

    transition:
        all .15s ease;
}

button:hover {
    background:
        #f8f9fc;

    border-color:
        #cbd5e1;
}

button.primary {
    background:
        #405189;

    color:
        white;

    border-color:
        #405189;
}

button.success {
    background:
        #10b981;

    color:
        white;

    border-color:
        #10b981;
}

.panel {
    margin-bottom:
        14px;

    padding:
        14px 16px;

    background:
        white;

    border:
        1px solid
        #e1e5ec;

    border-radius:
        6px;
}

.panel-title {
    margin-bottom:
        6px;

    font-size:
        13px;

    font-weight:
        700;
}

.panel-description {
    margin-bottom:
        10px;

    color:
        #64748b;

    font-size:
        11.5px;

    line-height:
        1.5;
}

textarea {
    width:
        100%;

    min-height:
        120px;

    padding:
        10px 12px;

    resize:
        vertical;

    background:
        #fafbfc;

    border:
        1px solid
        #dce1ea;

    border-radius:
        5px;

    outline:
        none;

    font-family:
        Consolas,
        monospace;

    font-size:
        11.5px;

    line-height:
        1.6;
}

.reading-material-card {
    margin-bottom:
        14px;

    padding:
        14px 16px;

    background:
        #f8faff;

    border:
        1px solid
        #dbeafe;

    border-left:
        4px solid
        #3b82f6;

    border-radius:
        6px;
}

.reading-material-header {
    display:
        flex;

    align-items:
        center;

    gap:
        8px;

    margin-bottom:
        10px;
}

.reading-icon {
    font-size:
        15px;

    color:
        #2563eb;
}

.reading-badge {
    padding:
        2px 7px;

    background:
        #eff6ff;

    color:
        #1d4ed8;

    border:
        1px solid
        #bfdbfe;

    border-radius:
        4px;

    font-size:
        10px;

    font-weight:
        700;
}

.reading-title {
    font-size:
        12px;

    font-weight:
        700;

    color:
        #1e3a8a;
}

.reading-material-content {
    color:
        #1e293b;

    font-size:
        12.5px;

    line-height:
        1.7;

    white-space:
        pre-wrap;
}

.section-divider {
    margin:
        18px 0 12px 0;

    padding:
        9px 14px;

    background:
        #eef2ff;

    border-left:
        4px solid
        #405189;

    border-radius:
        4px;

    font-size:
        13px;

    font-weight:
        700;

    color:
        #223363;
}

.card {
    margin-bottom:
        12px;

    padding:
        16px;

    background:
        white;

    border:
        1px solid
        #e0e5ed;

    border-radius:
        6px;
}

.card.has-answer {
    border-left:
        4px solid
        #10b981;
}

.question-top {
    display:
        flex;

    align-items:
        center;

    justify-content:
        space-between;

    gap:
        10px;

    margin-bottom:
        10px;
}

.question-title-row {
    display:
        flex;

    align-items:
        center;

    gap:
        8px;
}

.question-number {
    color:
        #405189;

    font-size:
        13.5px;

    font-weight:
        800;
}

.question-type {
    display:
        inline-block;

    padding:
        3px 8px;

    background:
        #f1f4fa;

    color:
        #64748b;

    border-radius:
        4px;

    font-size:
        10px;

    font-weight:
        700;
}

.question-text {
    margin-bottom:
        12px;

    color:
        #1e293b;

    font-size:
        13px;

    font-weight:
        600;

    line-height:
        1.65;

    white-space:
        pre-wrap;
}

.options-container {
    display:
        flex;

    flex-direction:
        column;

    gap:
        6px;
}

.option {
    display:
        flex;

    align-items:
        flex-start;

    gap:
        10px;

    padding:
        9px 12px;

    background:
        #f9fafc;

    border:
        1px solid
        #edf0f5;

    border-radius:
        5px;

    font-size:
        12px;

    line-height:
        1.5;
}

.option.is-correct {
    background:
        #ecfdf5;

    border-color:
        #6ee7b7;
}

.option-key {
    flex-shrink:
        0;

    color:
        #405189;

    font-weight:
        800;
}

.option-text {
    flex:
        1;

    color:
        #263248;
}

.option-badge {
    flex-shrink:
        0;

    padding:
        2px 7px;

    background:
        #10b981;

    color:
        white;

    border-radius:
        4px;

    font-size:
        10px;

    font-weight:
        700;
}

.tf-container {
    display:
        flex;

    flex-direction:
        column;

    gap:
        6px;
}

.tf-item {
    padding:
        9px 12px;

    background:
        #f9fafc;

    border:
        1px solid
        #edf0f5;

    border-radius:
        5px;

    font-size:
        12px;
}

.tf-main {
    display:
        flex;

    align-items:
        center;

    justify-content:
        space-between;

    gap:
        10px;
}

.tf-left {
    display:
        flex;

    gap:
        8px;

    flex:
        1;
}

.tf-key {
    color:
        #405189;

    font-weight:
        800;
}

.tf-badge {
    padding:
        3px 8px;

    border-radius:
        4px;

    font-size:
        10.5px;

    font-weight:
        800;
}

.tf-true {
    background:
        #dcfce7;

    color:
        #15803d;

    border:
        1px solid
        #86efac;
}

.tf-false {
    background:
        #fee2e2;

    color:
        #b91c1c;

    border:
        1px solid
        #fca5a5;
}

.tf-explain {
    margin-top:
        6px;

    padding-left:
        18px;

    font-size:
        11px;

    color:
        #475569;
}

.answer-box {
    margin-top:
        12px;

    padding:
        12px 14px;

    background:
        #f0fdf4;

    border:
        1px solid
        #bbf7d0;

    border-radius:
        6px;
}

.answer-title {
    margin-bottom:
        6px;

    color:
        #166534;

    font-size:
        12.5px;

    font-weight:
        700;
}

.answer-value {
    color:
        #047857;

    font-weight:
        800;
}

.explain {
    color:
        #1f2937;

    font-size:
        12px;

    line-height:
        1.6;
}

.message {
    display:
        none;

    position:
        fixed;

    right:
        18px;

    bottom:
        18px;

    z-index:
        60;

    padding:
        10px 16px;

    background:
        #182033;

    color:
        white;

    border-radius:
        6px;
}

.message.show {
    display:
        block;
}

.code-example {
    padding:
        10px 12px;

    overflow:
        auto;

    background:
        #111827;

    color:
        #d5dae4;

    border-radius:
        5px;

    font-family:
        Consolas,
        monospace;

    font-size:
        10.5px;

    white-space:
        pre;
}

@media (
    max-width: 600px
) {
    .container {
        padding:
            10px;
    }

    .toolbar {
        grid-template-columns:
            1fr;
    }
}

</style>

</head>

<body>

<div class="header">

    <div class="header-left">

        <div class="title">
            ${escapeHtml(data.title)}
        </div>

        <div class="subtitle">
            Student AI Helper
            •
            <i class="fa-solid fa-shield-halved"></i>
            Ẩn danh
        </div>

        <div
            id="viewerReqBar"
            style="
                ${CAPTURED_REQUESTS.length > 1
                ? "display:flex;"
                : "display:none;"
            }
                align-items:center;
                gap:6px;
                margin-top:5px;
            "
        >
            <span style="font-size:11px;color:#64748b;font-weight:600;">
                Request:
            </span>

            <select
                id="viewerReqSelect"
                style="
                    max-width:320px;
                    padding:3px 6px;
                    font-size:11px;
                    border:1px solid #cbd5e1;
                    border-radius:4px;
                    background:#fff;
                "
            >
                ${requestOptionsHtml}
            </select>
        </div>

    </div>

    <div class="badges">

        <div class="badge">
            ${data.questions.length} câu
        </div>

    </div>

</div>

<div class="container">

    <div class="toolbar">

        <button
            id="copyPromptBtn"
            class="primary"
        >
            <i class="fa-solid fa-copy"></i>
            Copy prompt gửi AI
        </button>

        <button id="toggleInputBtn">
            <i class="fa-solid fa-arrow-down-to-bracket"></i>
            Nhập kết quả AI
        </button>

        <button id="toggleJsonBtn">
            <i class="fa-solid fa-folder-open"></i>
            Dán JSON Network
        </button>

    </div>

    <div
        id="promptPanel"
        class="panel"
        style="display:none"
    >
        <div class="panel-title">
            Prompt gửi AI
        </div>

        <textarea
            id="aiPromptArea"
            readonly
        >${escapeHtml(prompt)}</textarea>
    </div>

    <div
        id="aiPanel"
        class="panel"
        style="display:none"
    >
        <div class="panel-title">
            Nhập kết quả từ AI
        </div>

        <textarea
            id="aiInput"
            placeholder='{"answers":[{"number":1,"answer":"C"}]}'
        ></textarea>

        <div
            style="
                display:flex;
                gap:8px;
                margin-top:9px;
            "
        >
            <button
                id="loadResultBtn"
                class="primary"
                style="flex:1"
            >
                Nạp kết quả
            </button>

            <button
                id="applyResultBtn"
                class="success"
                style="flex:1"
            >
                Tự điền vào trang
            </button>
        </div>

    </div>

    <div
        id="jsonPanel"
        class="panel"
        style="display:none"
    >
        <textarea
            id="jsonRawInput"
            placeholder='{"success":true,"data":{...}}'
        ></textarea>

        <button
            id="parseJsonBtn"
            class="primary"
        >
            Phân tích JSON
        </button>
    </div>

    <div id="questions">
        ${preRenderedQuestions}
    </div>

    <div class="panel">

        <div class="panel-title">
            Mẫu kết quả AI
        </div>

        <div class="code-example">{
  "answers": [
    {
      "number": 1,
      "answer": "C",
      "explanation": "..."
    }
  ]
}</div>

    </div>

</div>

<div
    id="message"
    class="message"
></div>

<script>

(function() {
    if (
        window.__SAH_HANDLERS_ATTACHED
    ) {
        return;
    }

    window.DATA =
        ${dataJSON};

    window.AI_PROMPT =
        ${promptJSON};

    window.AI_RESULTS =
        [];
})();

</script>

</body>
</html>`;
    }

    /* =========================
       VIEWER HANDLERS
    ========================= */

    function attachViewerHandlers(
        viewer,
        initialData,
        promptText
    ) {
        if (
            !viewer ||
            viewer.closed
        ) {
            return;
        }

        const doc =
            viewer.document;

        if (!doc) {
            return;
        }

        if (
            doc.__sah_handlers_attached
        ) {
            return;
        }

        doc.__sah_handlers_attached =
            true;

        let currentData =
            initialData;

        let currentPrompt =
            promptText;

        let currentResults =
            [];

        function showToast(text) {
            const el =
                doc.getElementById(
                    "message"
                );

            if (!el) {
                return;
            }

            el.textContent =
                text;

            el.classList.add(
                "show"
            );

            setTimeout(
                () =>
                    el.classList.remove(
                        "show"
                    ),
                2400
            );
        }

        function refreshQuestionsUI(
            results
        ) {
            const qContainer =
                doc.getElementById(
                    "questions"
                );

            if (qContainer) {
                qContainer.innerHTML =
                    buildQuestionsHTML(
                        currentData.questions,
                        results
                    );
            }
        }

        const copyPromptBtn =
            doc.getElementById(
                "copyPromptBtn"
            );

        if (copyPromptBtn) {
            copyPromptBtn.onclick =
                async () => {
                    try {
                        await navigator
                            .clipboard
                            .writeText(
                                currentPrompt
                            );

                        showToast(
                            "Đã copy prompt!"
                        );
                    } catch (_) {
                        const ta =
                            doc.createElement(
                                "textarea"
                            );

                        ta.value =
                            currentPrompt;

                        doc.body.appendChild(
                            ta
                        );

                        ta.select();

                        doc.execCommand(
                            "copy"
                        );

                        ta.remove();

                        showToast(
                            "Đã copy prompt!"
                        );
                    }
                };
        }

        const toggleInputBtn =
            doc.getElementById(
                "toggleInputBtn"
            );

        const aiPanel =
            doc.getElementById(
                "aiPanel"
            );

        const aiInput =
            doc.getElementById(
                "aiInput"
            );

        if (
            toggleInputBtn &&
            aiPanel
        ) {
            toggleInputBtn.onclick =
                () => {
                    const hidden =
                        aiPanel.style.display ===
                        "none" ||
                        !aiPanel.style.display;

                    aiPanel.style.display =
                        hidden
                            ? "block"
                            : "none";

                    if (
                        hidden &&
                        aiInput
                    ) {
                        aiInput.focus();
                    }
                };
        }

        const toggleJsonBtn =
            doc.getElementById(
                "toggleJsonBtn"
            );

        const jsonPanel =
            doc.getElementById(
                "jsonPanel"
            );

        const jsonRawInput =
            doc.getElementById(
                "jsonRawInput"
            );

        if (
            toggleJsonBtn &&
            jsonPanel
        ) {
            toggleJsonBtn.onclick =
                () => {
                    const hidden =
                        jsonPanel.style.display ===
                        "none" ||
                        !jsonPanel.style.display;

                    jsonPanel.style.display =
                        hidden
                            ? "block"
                            : "none";
                };
        }

        /*
         * Nạp JSON AI
         */
        const loadResultBtn =
            doc.getElementById(
                "loadResultBtn"
            );

        if (
            loadResultBtn &&
            aiInput
        ) {
            loadResultBtn.onclick =
                () => {
                    const raw =
                        aiInput.value.trim();

                    if (!raw) {
                        alert(
                            "Hãy dán kết quả AI."
                        );

                        return;
                    }

                    try {
                        currentResults =
                            parseAIJSON(
                                raw
                            );

                        refreshQuestionsUI(
                            currentResults
                        );

                        showToast(
                            `Đã nạp ${currentResults.length} kết quả.`
                        );
                    } catch (err) {
                        alert(
                            err.message
                        );
                    }
                };
        }

        /*
         * ÁP DỤNG ĐÁP ÁN
         */
        const applyResultBtn =
            doc.getElementById(
                "applyResultBtn"
            );

        if (applyResultBtn) {
            applyResultBtn.onclick =
                async () => {
                    if (
                        !currentResults ||
                        !currentResults.length
                    ) {
                        showToast(
                            "Chưa có kết quả AI."
                        );

                        return;
                    }

                    try {
                        const res =
                            await applyAnswers(
                                currentResults
                            );

                        showToast(
                            `Đã áp dụng ${res?.count || 0} câu.`
                        );
                    } catch (err) {
                        showToast(
                            "Lỗi: " +
                            err.message
                        );
                    }
                };
        }

        /*
         * Parse JSON Network
         */
        const parseJsonBtn =
            doc.getElementById(
                "parseJsonBtn"
            );

        if (
            parseJsonBtn &&
            jsonRawInput
        ) {
            parseJsonBtn.onclick =
                () => {
                    const raw =
                        jsonRawInput.value.trim();

                    if (!raw) {
                        return;
                    }

                    try {
                        const parsedObj =
                            JSON.parse(
                                raw
                            );

                        const parsedData =
                            parseNetworkAssignmentData(
                                parsedObj
                            );

                        if (
                            parsedData &&
                            parsedData.questions.length
                        ) {
                            currentData =
                                parsedData;

                            currentPrompt =
                                buildAIPrompt(
                                    parsedData
                                );

                            currentResults =
                                [];

                            refreshQuestionsUI(
                                []
                            );

                            showToast(
                                `Đã đọc ${parsedData.questions.length} câu.`
                            );
                        }
                    } catch (err) {
                        alert(
                            err.message
                        );
                    }
                };
        }

        /*
         * Chọn Request
         */
        const reqSelectEl =
            doc.getElementById(
                "viewerReqSelect"
            );

        if (
            reqSelectEl &&
            CAPTURED_REQUESTS.length > 1
        ) {
            reqSelectEl.onchange =
                () => {
                    const chosenId =
                        reqSelectEl.value;

                    const found =
                        CAPTURED_REQUESTS.find(
                            r =>
                                r.id ===
                                chosenId
                        );

                    if (
                        !found ||
                        !found.payload
                    ) {
                        return;
                    }

                    SELECTED_REQUEST_ID =
                        found.id;

                    SELECTION_MODE =
                        "manual";

                    updateActivePayload();

                    const parsed =
                        parseNetworkAssignmentData(
                            found.payload
                        );

                    if (
                        parsed &&
                        parsed.questions.length
                    ) {
                        currentData =
                            parsed;

                        currentPrompt =
                            buildAIPrompt(
                                parsed
                            );

                        currentResults =
                            [];

                        refreshQuestionsUI(
                            []
                        );
                    }
                };
        }
    }

    /* =========================
       VIEWER SETUP
    ========================= */

    function setupViewer(
        viewer,
        data,
        prompt
    ) {
        if (!viewer) {
            return;
        }

        function runAttach() {
            try {
                attachViewerHandlers(
                    viewer,
                    data,
                    prompt
                );
            } catch (err) {
                console.error(
                    "[SAH]",
                    err
                );
            }
        }

        if (
            viewer.document &&
            (
                viewer.document.readyState ===
                "complete" ||
                viewer.document.readyState ===
                "interactive"
            )
        ) {
            runAttach();
        } else if (
            viewer.addEventListener
        ) {
            viewer.addEventListener(
                "DOMContentLoaded",
                runAttach
            );

            viewer.addEventListener(
                "load",
                runAttach
            );
        }

        setTimeout(
            runAttach,
            50
        );

        setTimeout(
            runAttach,
            250
        );
    }

    /* =========================
       OPEN VIEWER
    ========================= */

    function openViewer(
        customData = null
    ) {
        const data =
            customData ||
            scanQuestions(true);

        if (
            !data ||
            !data.questions ||
            !data.questions.length
        ) {
            return {
                ok: false,
                message:
                    "Không tìm thấy câu hỏi."
            };
        }

        const prompt =
            buildAIPrompt(data);

        const html =
            buildViewerHTML(
                data,
                prompt
            );

        let viewer = null;

        try {
            viewer =
                window.open(
                    "about:blank",
                    "student_ai_helper_viewer",
                    [
                        "width=720",
                        "height=880",
                        "resizable=yes",
                        "scrollbars=yes"
                    ].join(",")
                );
        } catch (_) { }

        if (!viewer) {
            return {
                ok: false,
                reason:
                    "popup_blocked",
                html,
                data,
                prompt,
                count:
                    data.questions.length
            };
        }

        try {
            viewer.document.open();

            viewer.document.write(
                html
            );

            viewer.document.close();

            setupViewer(
                viewer,
                data,
                prompt
            );
        } catch (_) { }

        return {
            ok: true,
            source:
                data.source,
            count:
                data.questions.length,
            html,
            data,
            prompt
        };
    }

    /* =========================
       VIEWER -> PAGE
    ========================= */

    window.addEventListener(
        "message",
        async event => {
            const data =
                event.data;

            if (
                !data ||
                data.source !==
                "STUDENT_AI_HELPER"
            ) {
                return;
            }

            if (
                data.type ===
                "APPLY_ANSWERS"
            ) {
                await applyAnswers(
                    data.answers
                );
            }

            if (
                data.type ===
                "SWITCH_REQUEST"
            ) {
                const found =
                    CAPTURED_REQUESTS.find(
                        r =>
                            r.id ===
                            data.id
                    );

                if (found) {
                    SELECTED_REQUEST_ID =
                        found.id;

                    SELECTION_MODE =
                        "manual";

                    updateActivePayload();

                    const parsed =
                        parseNetworkAssignmentData(
                            found.payload
                        );

                    if (parsed) {
                        openViewer(
                            parsed
                        );
                    }
                }
            }
        }
    );



    /* =========================================================
       VERSION 1 - STEP BY STEP ANSWER ENGINE

       Luồng:
       - Nhận toàn bộ kết quả AI.
       - Chọn đáp án của câu đang hiển thị.
       - Với Đúng/Sai: chọn đủ các ý a/b/c/d.
       - Chờ nút "TRẢ LỜI" xuất hiện rồi bấm đúng 1 lần.
       - Chờ Angular chuyển sang câu kế tiếp và lặp lại.
    ========================================================= */

    function v1NormalizeText(value) {
        return String(value || "")
            .replace(/\u00a0/g, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    function v1GetStepRoot() {
        return document.querySelector("#test-step-question");
    }

    function v1GetQuestionNumber() {
        const root = v1GetStepRoot();
        if (!root) return null;

        const numEl = root.querySelector(".question-info .num, .num");
        if (!numEl) return null;

        const text = v1NormalizeText(numEl.textContent);
        const match = text.match(/(?:Câu|Question)\s*:?\s*(\d+)/i);
        return match ? Number(match[1]) : null;
    }

    function v1GetQuestionHash() {
        const root = v1GetStepRoot();
        if (!root) return "";
        const span = root.querySelector(".question-info .num span, .num span");
        return span ? v1NormalizeText(span.textContent) : "";
    }

    function v1GetSignature() {
        const root = v1GetStepRoot();
        if (!root) return "";

        const number = v1GetQuestionNumber();
        const hash = v1GetQuestionHash();
        const text = v1NormalizeText(
            root.querySelector(".question-name")?.textContent || ""
        ).slice(0, 100);

        return [number || "", hash || "", text].join("|");
    }

    function v1FindResult(results, number) {
        if (!Array.isArray(results) || !results.length) return null;

        if (number !== null && number !== undefined) {
            const byNumber = results.find(item => Number(item.number) === Number(number));
            if (byNumber) return byNumber;
        }

        if (number && results[number - 1]) {
            return results[number - 1];
        }

        return null;
    }

    function v1HighlightElement(element) {
        if (!element) return;
        ensureAIHighlightStyles();
        try {
            element.classList.add("sah-ai-selected");
            element.setAttribute("data-sah-ai-highlight", "1");
        } catch (_) {}
    }

    function v1HighlightLabel(element) {
        if (!element) return;
        ensureAIHighlightStyles();
        try {
            element.classList.add("sah-ai-answer-btn");
            element.setAttribute("data-sah-ai-highlight", "1");
        } catch (_) {}
    }

    async function v1ApplyMultipleChoice(root, result) {
        if (!root || !result) return false;

        const rawAnswer = String(result.answer || "").trim().toUpperCase();
        const wanted = rawAnswer.replace(/[.):]/g, "").trim();
        if (!wanted) return false;

        const options = Array.from(root.querySelectorAll(
            "app-test-school-question-option .question-option, .question-option"
        ));
        if (!options.length) return false;

        let target = null;
        let label = null;

        for (const option of options) {
            const labelEl = option.querySelector(".question-option-label");
            if (!labelEl) continue;

            const key = v1NormalizeText(labelEl.textContent)
                .replace(/[.):]/g, "")
                .toUpperCase();

            if (key === wanted) {
                target = option;
                label = labelEl;
                break;
            }
        }

        if (!target && /^[A-Z]$/.test(wanted)) {
            const index = wanted.charCodeAt(0) - 65;
            if (index >= 0 && index < options.length) {
                target = options[index];
                label = target.querySelector(".question-option-label");
            }
        }

        if (!target) return false;

        const input = target.querySelector("input[type='checkbox'], input[type='radio']");
        v1HighlightElement(target);
        v1HighlightLabel(label);

        try {
            // Click vào chính chữ A/B/C/D; event sẽ bubble lên .question-option của Angular.
            if (label) label.click();
            else target.click();
        } catch (_) {
            try { target.click(); } catch (_) {}
        }

        await sleep(140);

        // Fallback khi site chưa nhận click ở label.
        if (input && !input.checked) {
            try { target.click(); } catch (_) {}
            await sleep(120);
        }

        // Một số bản Angular không phản ánh checked ngay, nhưng đã đổi nút sang TRẢ LỜI.
        if (input?.checked) return true;
        if (v1IsAnswerButton(v1GetSubmitButton())) return true;

        return true;
    }

    function v1GetTrueFalseKey(child, index) {
        const charEl = child.querySelector(".option-char");
        if (charEl) {
            const raw = v1NormalizeText(charEl.textContent)
                .replace(/[.):]/g, "")
                .trim()
                .toUpperCase();
            if (raw) return raw;
        }
        return String.fromCharCode(65 + index);
    }

    function v1ToBoolean(value) {
        if (value === true) return true;
        if (value === false) return false;

        const text = String(value ?? "").trim().toLowerCase();
        if (["true", "1", "đúng", "dung"].includes(text)) return true;
        if (["false", "0", "sai"].includes(text)) return false;
        return null;
    }

    async function v1ApplyTrueFalse(root, result) {
        if (!root || !result) return false;

        const answers = result.answers || {};
        const children = Array.from(root.querySelectorAll(
            "app-test-school-question-true-false .child-content, .child-content"
        ));
        if (!children.length) return false;

        let applied = 0;
        let required = 0;

        for (let i = 0; i < children.length; i++) {
            const child = children[i];
            const key = v1GetTrueFalseKey(child, i);

            let raw = answers[key];
            if (raw === undefined) raw = answers[key.toLowerCase()];

            const wanted = v1ToBoolean(raw);
            if (wanted === null) continue;
            required++;

            const value = wanted ? "true" : "false";
            const input = child.querySelector(`input[type="radio"][value="${value}"]`);
            if (!input) continue;

            const labels = Array.from(child.querySelectorAll("label"));
            const label = labels.find(item => item.htmlFor === input.id) || null;

            v1HighlightElement(child);
            v1HighlightLabel(label);

            try {
                if (label) label.click();
                else input.click();
            } catch (_) {
                try { input.click(); } catch (_) {}
            }

            await sleep(90);

            if (!input.checked) {
                try { input.click(); } catch (_) {}
                await sleep(70);
            }

            if (input.checked) applied++;
        }

        return required > 0 && applied === required;
    }

    function v1GetSubmitButton() {
        const root = v1GetStepRoot();
        if (!root) return null;
        // Scope trong câu hỏi để không nhầm nút "Nộp Bài" ở header.
        return root.querySelector(".submit-bar button");
    }

    function v1IsAnswerButton(button) {
        if (!button) return false;
        const text = v1NormalizeText(button.textContent).toLowerCase();
        return text.includes("trả lời") || text.includes("tra loi");
    }

    async function v1WaitForAnswerButton(timeout = 5000) {
        const started = Date.now();
        while (Date.now() - started < timeout) {
            const button = v1GetSubmitButton();
            if (button && v1IsAnswerButton(button) && !button.disabled) {
                return button;
            }
            await sleep(100);
        }
        return null;
    }

    async function v1WaitQuestionChange(oldSignature, timeout = 12000) {
        const started = Date.now();
        while (Date.now() - started < timeout) {
            await sleep(140);
            const root = v1GetStepRoot();
            if (!root) continue;

            const newSignature = v1GetSignature();
            if (newSignature && newSignature !== oldSignature) {
                await sleep(320);
                return true;
            }
        }
        return false;
    }

    async function applyAnswersVersion1(results) {
        if (!Array.isArray(results) || !results.length) {
            return { ok: false, count: 0, message: "Không có đáp án AI." };
        }

        let count = 0;
        const answered = new Set();
        const maxLoop = Math.max(results.length + 5, 10);

        for (let loop = 0; loop < maxLoop; loop++) {
            const root = v1GetStepRoot();
            if (!root) {
                return {
                    ok: count > 0,
                    count,
                    message: "Không còn giao diện câu hỏi dạng Version 1."
                };
            }

            const number = v1GetQuestionNumber();
            if (number === null) {
                return {
                    ok: count > 0,
                    count,
                    message: "Không xác định được số câu hiện tại."
                };
            }

            if (answered.has(number)) {
                return {
                    ok: count > 0,
                    count,
                    message: `Câu ${number} đã được xử lý trước đó; dừng để tránh lặp.`
                };
            }

            const result = v1FindResult(results, number);
            if (!result) {
                return {
                    ok: count > 0,
                    count,
                    message: `Không tìm thấy đáp án AI cho Câu ${number}.`
                };
            }

            const oldSignature = v1GetSignature();
            let selected = false;

            if (
                root.querySelector("app-test-school-question-true-false") ||
                root.querySelector(".true-false")
            ) {
                selected = await v1ApplyTrueFalse(root, result);
            } else if (
                root.querySelector("app-test-school-question-option") ||
                root.querySelector(".question-option")
            ) {
                selected = await v1ApplyMultipleChoice(root, result);
            }

            if (!selected) {
                return {
                    ok: count > 0,
                    count,
                    message: `Không chọn đủ đáp án cho Câu ${number}.`
                };
            }

            const answerButton = await v1WaitForAnswerButton(5000);
            if (!answerButton) {
                return {
                    ok: count > 0,
                    count,
                    message: `Đã chọn Câu ${number} nhưng nút TRẢ LỜI chưa xuất hiện.`
                };
            }

            await sleep(180);

            try {
                // Yêu cầu Version 1: bấm TRẢ LỜI đúng 1 lần.
                answerButton.click();
            } catch (_) {
                return {
                    ok: count > 0,
                    count,
                    message: `Không bấm được TRẢ LỜI ở Câu ${number}.`
                };
            }

            answered.add(number);
            count++;

            if (answered.size >= results.length) {
                return {
                    ok: true,
                    count,
                    message: "Đã xử lý toàn bộ đáp án theo Version 1."
                };
            }

            const changed = await v1WaitQuestionChange(oldSignature, 12000);
            if (!changed) {
                return {
                    ok: true,
                    count,
                    message: `Đã trả lời Câu ${number}, nhưng trang chưa tự chuyển sang câu tiếp theo.`
                };
            }
        }

        return {
            ok: count > 0,
            count,
            message: "Version 1 đã dừng để tránh lặp vô hạn."
        };
    }


    /* =========================
       EXTENSION MESSAGES
    ========================= */


    /* =========================================================
       PERSISTENT AI HIGHLIGHT ENGINE v1.4

       Mục tiêu:
       - Kết quả AI đã nạp được lưu trong chrome.storage.local.
       - Reload/F5 trang vẫn tô vàng đúng đáp án.
       - Angular render lại / chuyển câu trong SPA vẫn tự tô lại.
       - CHỈ HIGHLIGHT, tuyệt đối không tự click/chọn đáp án.
       - Hỗ trợ cả giao diện Default và giao diện Step Version 1.
    ========================================================= */

    let PERSISTENT_HIGHLIGHT_TIMER = null;
    let PERSISTENT_HIGHLIGHT_OBSERVER = null;
    let PERSISTENT_HIGHLIGHT_STARTED = false;

    function persistentNormalizeLetter(value) {
        return String(value ?? "")
            .replace(/[.):]/g, "")
            .trim()
            .toUpperCase();
    }

    function persistentGetResultByNumber(number) {
        if (!Array.isArray(LAST_AI_RESULTS) || !LAST_AI_RESULTS.length) {
            return null;
        }

        if (number !== null && number !== undefined) {
            const exact = LAST_AI_RESULTS.find(item =>
                Number(item?.number) === Number(number)
            );
            if (exact) return exact;

            // Fallback cho JSON chỉ theo thứ tự mảng.
            const idx = Number(number) - 1;
            if (idx >= 0 && idx < LAST_AI_RESULTS.length) {
                return LAST_AI_RESULTS[idx];
            }
        }

        return null;
    }

    function persistentGetAnyQuestionNumber(root) {
        if (!root) return null;

        const candidates = [
            root.querySelector?.(".quetion-number"),
            root.querySelector?.(".question-info .num"),
            root.querySelector?.(".num")
        ].filter(Boolean);

        for (const el of candidates) {
            const text = normalize(el.textContent || "");
            const m = text.match(/(?:Câu|Question)\s*:?[\s\u00a0]*(\d+)/i);
            if (m) return Number(m[1]);
        }

        return null;
    }

    function persistentMarkContainer(el) {
        if (!el) return;
        ensureAIHighlightStyles();
        try {
            el.classList.add("sah-ai-selected");
            el.setAttribute("data-sah-ai-highlight", "1");
        } catch (_) {}
    }

    function persistentMarkAnswer(el) {
        if (!el) return;
        ensureAIHighlightStyles();
        try {
            el.classList.add("sah-ai-answer-btn");
            el.setAttribute("data-sah-ai-highlight", "1");
        } catch (_) {}
    }

    function clearAllPersistentAIHighlights() {
        try {
            document.querySelectorAll(".sah-ai-selected").forEach(el => {
                el.classList.remove("sah-ai-selected");
            });
            document.querySelectorAll(".sah-ai-answer-btn").forEach(el => {
                el.classList.remove("sah-ai-answer-btn");
            });
            document.querySelectorAll('[data-sah-ai-highlight="1"]').forEach(el => {
                el.removeAttribute("data-sah-ai-highlight");
            });
        } catch (_) {}
    }

    function persistentHighlightMultipleChoice(root, result) {
        if (!root || !result) return false;

        const wanted = persistentNormalizeLetter(result.answer);
        if (!wanted) return false;

        const options = Array.from(root.querySelectorAll(
            "app-docx-question-multiple-choice .options > .option, " +
            ".question-option, " +
            ".options > .option"
        ));

        if (!options.length) return false;

        let target = null;
        let label = null;

        for (const option of options) {
            const labelEl = option.querySelector(
                ".item-answer, .question-option-label"
            );
            if (!labelEl) continue;

            const key = persistentNormalizeLetter(labelEl.textContent);
            if (key === wanted) {
                target = option;
                label = labelEl;
                break;
            }
        }

        if (!target && /^[A-Z]$/.test(wanted)) {
            const idx = wanted.charCodeAt(0) - 65;
            if (idx >= 0 && idx < options.length) {
                target = options[idx];
                label = target.querySelector(
                    ".item-answer, .question-option-label"
                );
            }
        }

        if (!target) return false;

        persistentMarkContainer(target);
        persistentMarkAnswer(label);
        return true;
    }

    function persistentTFBoolean(value) {
        if (value === true || value === false) return value;
        const text = normalize(value).toLowerCase();
        if (["true", "1", "đúng", "dung"].includes(text)) return true;
        if (["false", "0", "sai"].includes(text)) return false;
        return null;
    }

    function persistentGetTFKey(statement, index) {
        const keyEl = statement.querySelector(
            ".option-char, .item-option, .statement-label, .question-option-label"
        );

        if (keyEl) {
            const key = persistentNormalizeLetter(keyEl.textContent);
            if (key) return key;
        }

        return String.fromCharCode(65 + index);
    }

    function persistentFindTFControl(statement, wanted) {
        const wantedValue = wanted ? "true" : "false";

        // Version 1: radio true/false + label.
        const radio = statement.querySelector(
            `input[type="radio"][value="${wantedValue}"]`
        );
        if (radio) {
            let label = null;
            if (radio.id) {
                try {
                    label = statement.querySelector(`label[for="${CSS.escape(radio.id)}"]`);
                } catch (_) {
                    label = Array.from(statement.querySelectorAll("label"))
                        .find(el => el.htmlFor === radio.id) || null;
                }
            }
            return label || radio;
        }

        // Default/Docx: nút/span chữ Đúng/Sai.
        const controls = Array.from(statement.querySelectorAll(
            ".answer .item-answer, .true-false label, button, .cursor-pointer"
        ));

        for (const control of controls) {
            const text = normalize(control.textContent).toLowerCase();
            const isTrue = text.includes("đúng") || text === "true";
            const isFalse = text.includes("sai") || text === "false";
            if (wanted && isTrue) return control;
            if (!wanted && isFalse) return control;
        }

        return null;
    }

    function persistentHighlightTrueFalse(root, result) {
        if (!root || !result || !result.answers) return false;

        let statements = Array.from(root.querySelectorAll(
            "app-test-school-question-true-false .child-content, " +
            ".child-content, " +
            "app-docx-question-true-false-test .options > .option, " +
            ".row-statement, tr.statement-row"
        ));

        // Chỉ fallback .options > .option khi đang ở component đúng/sai,
        // tránh hiểu nhầm option trắc nghiệm thành statement.
        if (!statements.length && root.querySelector("app-docx-question-true-false-test")) {
            statements = Array.from(root.querySelectorAll(".options > .option"));
        }

        if (!statements.length) return false;

        let marked = 0;
        statements.forEach((statement, index) => {
            const key = persistentGetTFKey(statement, index);
            let raw = result.answers[key];
            if (raw === undefined) raw = result.answers[key.toLowerCase()];

            const wanted = persistentTFBoolean(raw);
            if (wanted === null) return;

            const control = persistentFindTFControl(statement, wanted);
            if (!control) return;

            persistentMarkContainer(statement);
            persistentMarkAnswer(control);
            marked++;
        });

        return marked > 0;
    }

    function persistentHighlightShortAnswer(root, result) {
        if (!root || !result || result.answer === undefined || result.answer === null) {
            return false;
        }

        const input = root.querySelector(
            "input[type='text'], input:not([type]), textarea, .short-answer-input"
        );
        if (!input) return false;

        // Chỉ tô vàng, không tự thay đổi value sau reload.
        persistentMarkContainer(input);
        return true;
    }

    function persistentHighlightStepPage() {
        const root = document.querySelector("#test-step-question");
        if (!root) return 0;

        const number = persistentGetAnyQuestionNumber(root);
        const result = persistentGetResultByNumber(number);
        if (!result) return 0;

        if (
            root.querySelector("app-test-school-question-true-false") ||
            root.querySelector(".true-false") ||
            (result.answers && typeof result.answers === "object")
        ) {
            return persistentHighlightTrueFalse(root, result) ? 1 : 0;
        }

        if (
            root.querySelector("app-test-school-question-option") ||
            root.querySelector(".question-option")
        ) {
            return persistentHighlightMultipleChoice(root, result) ? 1 : 0;
        }

        return persistentHighlightShortAnswer(root, result) ? 1 : 0;
    }

    function persistentHighlightFullPage() {
        let count = 0;
        const questions = Array.from(document.querySelectorAll(
            ".question[id], .question-container"
        ));

        const seen = new Set();
        for (const root of questions) {
            // Bỏ root con trùng nhau.
            if (seen.has(root)) continue;
            seen.add(root);

            const number = persistentGetAnyQuestionNumber(root);
            const result = persistentGetResultByNumber(number);
            if (!result) continue;

            let ok = false;
            if (
                root.querySelector("app-docx-question-true-false-test") ||
                (result.answers && typeof result.answers === "object")
            ) {
                ok = persistentHighlightTrueFalse(root, result);
            } else if (
                root.querySelector("app-docx-question-multiple-choice") ||
                root.querySelector(".question-option")
            ) {
                ok = persistentHighlightMultipleChoice(root, result);
            } else {
                ok = persistentHighlightShortAnswer(root, result);
            }

            if (ok) count++;
        }

        return count;
    }

    function restorePersistentAIHighlights() {
        ensureAIHighlightStyles();
        clearAllPersistentAIHighlights();

        if (!Array.isArray(LAST_AI_RESULTS) || !LAST_AI_RESULTS.length) {
            return 0;
        }

        let count = 0;
        count += persistentHighlightStepPage();
        count += persistentHighlightFullPage();
        return count;
    }

    function schedulePersistentAIHighlight(reason = "dom") {
        if (PERSISTENT_HIGHLIGHT_TIMER) {
            clearTimeout(PERSISTENT_HIGHLIGHT_TIMER);
        }

        PERSISTENT_HIGHLIGHT_TIMER = setTimeout(() => {
            PERSISTENT_HIGHLIGHT_TIMER = null;
            try {
                restorePersistentAIHighlights();
            } catch (_) {}
        }, reason === "storage-init" ? 80 : 140);
    }

    function startPersistentAIHighlightEngine() {
        if (PERSISTENT_HIGHLIGHT_STARTED) return;
        PERSISTENT_HIGHLIGHT_STARTED = true;

        schedulePersistentAIHighlight("start");

        const attachObserver = () => {
            if (!document.body || PERSISTENT_HIGHLIGHT_OBSERVER) return;

            PERSISTENT_HIGHLIGHT_OBSERVER = new MutationObserver(mutations => {
                const relevant = mutations.some(mutation =>
                    mutation.type === "childList" &&
                    (mutation.addedNodes.length > 0 || mutation.removedNodes.length > 0)
                );
                if (relevant) schedulePersistentAIHighlight("mutation");
            });

            PERSISTENT_HIGHLIGHT_OBSERVER.observe(document.body, {
                childList: true,
                subtree: true
            });
        };

        if (document.body) {
            attachObserver();
        } else {
            document.addEventListener("DOMContentLoaded", attachObserver, { once: true });
        }

        // Khi popup nạp/xóa kết quả, các tab đang mở cập nhật highlight ngay.
        try {
            if (chrome?.storage?.onChanged) {
                chrome.storage.onChanged.addListener((changes, areaName) => {
                    if (areaName !== "local" || !changes.LAST_AI_RESULTS) return;

                    const next = changes.LAST_AI_RESULTS.newValue;
                    LAST_AI_RESULTS = Array.isArray(next) ? next : null;

                    if (!LAST_AI_RESULTS || !LAST_AI_RESULTS.length) {
                        clearAllPersistentAIHighlights();
                    } else {
                        schedulePersistentAIHighlight("storage-change");
                    }
                });
            }
        } catch (_) {}
    }

    startPersistentAIHighlightEngine();

    chrome.runtime.onMessage.addListener(
        (
            message,
            sender,
            sendResponse
        ) => {
            /*
             * STATUS
             */
            if (
                message.type ===
                "SAH_CHECK_STATUS"
            ) {
                (
                    async () => {
                        if (
                            !CAPTURED_REQUESTS.length
                        ) {
                            const assignId =
                                detectCurrentAssignId();

                            if (assignId) {
                                await fetchOnluyenAssignment(
                                    assignId
                                );
                            }
                        }

                        updateActivePayload();

                        const hasNetwork =
                            !!MEMORY_NETWORK_PAYLOAD;

                        let count = 0;
                        let title = "";

                        if (hasNetwork) {
                            try {
                                const parsed =
                                    parseNetworkAssignmentData(
                                        MEMORY_NETWORK_PAYLOAD
                                    );

                                if (parsed) {
                                    count =
                                        parsed.questions.length;

                                    title =
                                        parsed.title;
                                }
                            } catch (_) { }
                        }

                        const reqSummaries =
                            CAPTURED_REQUESTS.map(
                                r => ({
                                    id:
                                        r.id,
                                    title:
                                        r.title,
                                    url:
                                        r.url,
                                    cleanPath:
                                        r.cleanPath,
                                    method:
                                        r.method,
                                    timestamp:
                                        r.timestamp,
                                    questionCount:
                                        r.questionCount,
                                    isSelected:
                                        r.id ===
                                        SELECTED_REQUEST_ID
                                })
                            );

                        sendResponse({
                            hasNetwork:
                                hasNetwork &&
                                count > 0,
                            networkCount:
                                count,
                            title:
                                title,
                            mode:
                                SELECTION_MODE,
                            selectedId:
                                SELECTED_REQUEST_ID,
                            requests:
                                reqSummaries
                        });
                    }
                )();

                return true;
            }

            /*
             * REQUEST LIST
             */
            if (
                message.type ===
                "SAH_GET_REQUESTS"
            ) {
                updateActivePayload();

                const reqSummaries =
                    CAPTURED_REQUESTS.map(
                        r => ({
                            id:
                                r.id,
                            title:
                                r.title,
                            url:
                                r.url,
                            cleanPath:
                                r.cleanPath,
                            method:
                                r.method,
                            timestamp:
                                r.timestamp,
                            questionCount:
                                r.questionCount,
                            isSelected:
                                r.id ===
                                SELECTED_REQUEST_ID
                        })
                    );

                sendResponse({
                    ok: true,
                    mode:
                        SELECTION_MODE,
                    selectedId:
                        SELECTED_REQUEST_ID,
                    requests:
                        reqSummaries
                });

                return true;
            }

            /*
             * SELECT REQUEST
             */
            if (
                message.type ===
                "SAH_SELECT_REQUEST"
            ) {
                const reqId =
                    message.id;

                const found =
                    CAPTURED_REQUESTS.find(
                        r =>
                            r.id ===
                            reqId
                    );

                if (found) {
                    SELECTED_REQUEST_ID =
                        found.id;

                    SELECTION_MODE =
                        "manual";

                    updateActivePayload();

                    sendResponse({
                        ok: true,
                        mode:
                            SELECTION_MODE,
                        selectedId:
                            SELECTED_REQUEST_ID,
                        questionCount:
                            found.questionCount,
                        title:
                            found.title
                    });
                } else {
                    sendResponse({
                        ok: false,
                        message:
                            "Không tìm thấy request."
                    });
                }

                return true;
            }

            /*
             * MODE
             */
            if (
                message.type ===
                "SAH_SET_MODE"
            ) {
                const mode =
                    message.mode ===
                        "manual"
                        ? "manual"
                        : "auto";

                SELECTION_MODE =
                    mode;

                updateActivePayload();

                sendResponse({
                    ok: true,
                    mode:
                        SELECTION_MODE,
                    selectedId:
                        SELECTED_REQUEST_ID
                });

                return true;
            }

            /*
             * SAVE PREF
             */
            if (
                message.type ===
                "SAH_SAVE_PREFERENCES"
            ) {
                const mode =
                    message.mode ||
                    SELECTION_MODE;

                try {
                    chrome.storage.local.set(
                        {
                            sah_selection_mode:
                                mode
                        },
                        () => {
                            sendResponse({
                                ok: true
                            });
                        }
                    );
                } catch (_) {
                    sendResponse({
                        ok: true
                    });
                }

                return true;
            }

            /*
             * SCAN NETWORK
             */
            if (
                message.type ===
                "SAH_SCAN_NETWORK"
            ) {
                (
                    async () => {
                        const assignId =
                            detectCurrentAssignId();

                        if (
                            assignId &&
                            (
                                !CAPTURED_REQUESTS.length ||
                                message.refresh
                            )
                        ) {
                            await fetchOnluyenAssignment(
                                assignId
                            );
                        }

                        updateActivePayload();

                        const data =
                            scanNetworkQuestions(
                                message.requestId ||
                                null
                            );

                        if (
                            data &&
                            data.questions.length
                        ) {
                            sendResponse({
                                ok: true,
                                source:
                                    "network",
                                title:
                                    data.title,
                                count:
                                    data.questions.length,
                                mode:
                                    SELECTION_MODE,
                                selectedId:
                                    SELECTED_REQUEST_ID,
                                totalRequests:
                                    CAPTURED_REQUESTS.length
                            });
                        } else {
                            sendResponse({
                                ok: false,
                                message:
                                    "Chưa có dữ liệu Network."
                            });
                        }
                    }
                )();

                return true;
            }

            /*
             * SCAN DOM
             */
            if (
                message.type ===
                "SAH_SCAN_DOM"
            ) {
                const data =
                    scanDOMQuestions();

                sendResponse({
                    ok:
                        data.questions.length >
                        0,
                    source:
                        "dom",
                    title:
                        data.title,
                    count:
                        data.questions.length
                });

                return true;
            }

            /*
             * LOAD MANUAL JSON
             */
            if (
                message.type ===
                "SAH_LOAD_JSON"
            ) {
                try {
                    const parsed =
                        parseNetworkAssignmentData(
                            message.json
                        );

                    if (
                        parsed &&
                        parsed.questions.length
                    ) {
                        const reqItem =
                            addCapturedRequest(
                                message.json,
                                {
                                    id:
                                        "paste_" +
                                        Date.now(),
                                    url:
                                        "[Thủ công] Dán JSON",
                                    method:
                                        "PASTE",
                                    timestamp:
                                        Date.now()
                                }
                            );

                        if (reqItem) {
                            SELECTED_REQUEST_ID =
                                reqItem.id;

                            SELECTION_MODE =
                                "manual";
                        }

                        MEMORY_NETWORK_PAYLOAD =
                            message.json;

                        const result =
                            openViewer(
                                parsed
                            );

                        sendResponse({
                            ok: true,
                            count:
                                parsed.questions.length,
                            title:
                                parsed.title,
                            ...result
                        });
                    } else {
                        sendResponse({
                            ok: false,
                            message:
                                "JSON không có câu hỏi."
                        });
                    }
                } catch (err) {
                    sendResponse({
                        ok: false,
                        message:
                            err.message
                    });
                }

                return true;
            }



            /*
             * APPLY VERSION 1 - STEP BY STEP
             */
            if (
                message.type ===
                "SAH_APPLY_STEP_V1"
            ) {
                (
                    async () => {
                        try {
                            if (Array.isArray(message.answers) && message.answers.length) {
                                LAST_AI_RESULTS = message.answers;
                                try {
                                    chrome.storage.local.set({ LAST_AI_RESULTS: message.answers });
                                } catch (_) {}
                            }

                            const result =
                                await applyAnswersVersion1(
                                    message.answers
                                );

                            schedulePersistentAIHighlight("v1-complete");

                            sendResponse({
                                ok:
                                    result.ok,
                                count:
                                    result.count || 0,
                                message:
                                    result.message || ""
                            });
                        } catch (err) {
                            sendResponse({
                                ok: false,
                                count: 0,
                                message:
                                    err.message
                            });
                        }
                    }
                )();

                return true;
            }


            /*
             * APPLY AI ANSWERS
             */
            if (
                message.type ===
                "SAH_APPLY_ANSWERS"
            ) {
                (
                    async () => {
                        try {
                            const res =
                                await applyAnswers(
                                    message.answers
                                );

                            schedulePersistentAIHighlight("default-apply");

                            sendResponse({
                                ok: true,
                                count:
                                    res?.count ??
                                    res,
                                detail:
                                    res?.detail ||
                                    null
                            });
                        } catch (err) {
                            sendResponse({
                                ok: false,
                                message:
                                    err.message
                            });
                        }
                    }
                )();

                return true;
            }

            /*
             * SAVED AI RESULT
             */
            if (
                message.type ===
                "SAH_GET_SAVED_AI_RESULTS"
            ) {
                sendResponse({
                    ok: true,
                    answers:
                        LAST_AI_RESULTS
                });

                return true;
            }

            /*
             * VIEWER DATA
             */
            if (
                message.type ===
                "SAH_GET_VIEWER_DATA"
            ) {
                let data = null;

                if (
                    message.source ===
                    "network" ||
                    message.requestId
                ) {
                    data =
                        scanNetworkQuestions(
                            message.requestId ||
                            null
                        );
                } else if (
                    message.source ===
                    "dom"
                ) {
                    data =
                        scanDOMQuestions();
                } else {
                    data =
                        scanQuestions(
                            true
                        );
                }

                if (
                    !data ||
                    !data.questions ||
                    !data.questions.length
                ) {
                    sendResponse({
                        ok: false,
                        message:
                            "Không tìm thấy câu hỏi."
                    });

                    return true;
                }

                const prompt =
                    buildAIPrompt(
                        data
                    );

                const html =
                    buildViewerHTML(
                        data,
                        prompt
                    );

                sendResponse({
                    ok: true,
                    data:
                        data,
                    prompt:
                        prompt,
                    html:
                        html,
                    count:
                        data.questions.length,
                    title:
                        data.title
                });

                return true;
            }

            /*
             * OPEN
             */
            if (
                message.type ===
                "SAH_OPEN"
            ) {
                let data = null;

                if (
                    message.source ===
                    "network" ||
                    message.requestId
                ) {
                    data =
                        scanNetworkQuestions(
                            message.requestId ||
                            null
                        );
                } else if (
                    message.source ===
                    "dom"
                ) {
                    data =
                        scanDOMQuestions();
                } else {
                    data =
                        scanQuestions(
                            true
                        );
                }

                const result =
                    openViewer(
                        data
                    );

                sendResponse(
                    result
                );

                return true;
            }
        }
    );

    /*
     * Lấy đề Onluyen sau khi trang sẵn sàng
     */
    try {
        const initAssignId =
            detectCurrentAssignId();

        if (initAssignId) {
            fetchOnluyenAssignment(
                initAssignId
            );
        }
    } catch (_) { }

})();


/* ============================================================
   AUTO-SELECT ENGINE

   QUAN TRỌNG:
   Không tự chọn A/option đầu tiên nữa.

   Multiple Choice chỉ được chọn khi đã có AI result,
   thông qua applyMultipleChoice() ở trên.

   Nếu không bỏ engine chọn A mặc định thì:
   - AI highlight C
   - nhưng website có thể vẫn nhận A
============================================================ */

(function autoSelectEngine() {

    var DELAY =
        80;

    var MAX_WAIT =
        15000;

    var DEBOUNCE =
        400;

    function triggerClick(el) {
        if (!el) {
            return;
        }

        var types = [
            "mouseenter",
            "mouseover",
            "mousedown",
            "mouseup",
            "click"
        ];

        for (
            var i = 0;
            i < types.length;
            i++
        ) {
            try {
                el.dispatchEvent(
                    new MouseEvent(
                        types[i],
                        {
                            bubbles:
                                true,
                            cancelable:
                                true,
                            composed:
                                true,
                            view:
                                window
                        }
                    )
                );
            } catch (_) { }
        }
    }

    function sleep(ms) {
        return new Promise(
            function (resolve) {
                setTimeout(
                    resolve,
                    ms
                );
            }
        );
    }

    function hasQuestions() {
        return !!(
            document.querySelector(
                "app-docx-question-multiple-choice"
            ) ||
            document.querySelector(
                "app-docx-question-true-false-test"
            )
        );
    }

    /*
     * ĐÃ TẮT AUTO CHỌN A
     */
    async function selectMultipleChoice() {

        /*
         * Không:
         *
         * var firstOpt =
         *   q.querySelector(
         *      ".options > .option"
         *   );
         *
         * Không tự click A nữa.
         *
         * Việc click sẽ do:
         *
         * applyMultipleChoice()
         *
         * thực hiện sau khi AI có đáp án.
         */

        return 0;
    }

    /*
     * Giữ phần True/False cũ
     */
    async function selectTrueFalse() {
        var questions =
            document.querySelectorAll(
                "app-docx-question-true-false-test"
            );

        var count =
            0;

        for (
            var i = 0;
            i < questions.length;
            i++
        ) {
            var q =
                questions[i];

            var subItems =
                q.querySelectorAll(
                    ".options > .option"
                );

            for (
                var j = 0;
                j < subItems.length;
                j++
            ) {
                var sub =
                    subItems[j];

                if (
                    sub.querySelector(
                        ".item-answer.active"
                    )
                ) {
                    continue;
                }

                /*
                 * Không chủ động click True/False nếu
                 * chưa có AI result.
                 *
                 * Vì nếu giữ dòng:
                 *
                 * var btn =
                 * sub.querySelector(
                 *   ".item-answer:first-child"
                 * );
                 *
                 * thì hệ thống cũng sẽ tự chọn
                 * phương án đầu tiên giống lỗi A.
                 */

                continue;
            }
        }

        return count;
    }

    async function runAutoSelect() {
        var mc =
            await selectMultipleChoice();

        var tf =
            await selectTrueFalse();

        if (
            mc + tf > 0
        ) {
            console.info(
                "[AutoSelect] MC: " +
                mc +
                " TF: " +
                tf
            );
        }
    }

    var engineStarted =
        false;

    var debounceTimer =
        null;

    function scheduleRun() {
        if (debounceTimer) {
            clearTimeout(
                debounceTimer
            );
        }

        debounceTimer =
            setTimeout(
                runAutoSelect,
                DEBOUNCE
            );
    }

    function startEngine() {
        if (engineStarted) {
            return;
        }

        engineStarted =
            true;

        runAutoSelect();

        var observer =
            new MutationObserver(
                function (mutations) {
                    var hasNew =
                        mutations.some(
                            function (
                                mutation
                            ) {
                                return Array
                                    .from(
                                        mutation
                                            .addedNodes
                                    )
                                    .some(
                                        function (
                                            node
                                        ) {
                                            if (
                                                node.nodeType !==
                                                1 ||
                                                !node.querySelector
                                            ) {
                                                return false;
                                            }

                                            return !!(
                                                node.querySelector(
                                                    "app-docx-question-multiple-choice"
                                                ) ||
                                                node.querySelector(
                                                    "app-docx-question-true-false-test"
                                                ) ||
                                                (
                                                    node.tagName &&
                                                    (
                                                        node.tagName
                                                            .toLowerCase() ===
                                                        "app-docx-question-multiple-choice" ||
                                                        node.tagName
                                                            .toLowerCase() ===
                                                        "app-docx-question-true-false-test"
                                                    )
                                                )
                                            );
                                        }
                                    );
                            }
                        );

                    if (hasNew) {
                        scheduleRun();
                    }
                }
            );

        observer.observe(
            document.body,
            {
                childList:
                    true,
                subtree:
                    true
            }
        );
    }

    var waited =
        0;

    var pollTimer =
        setInterval(
            function () {
                waited +=
                    300;

                if (
                    hasQuestions()
                ) {
                    clearInterval(
                        pollTimer
                    );

                    startEngine();
                } else if (
                    waited >=
                    MAX_WAIT
                ) {
                    clearInterval(
                        pollTimer
                    );
                }
            },
            300
        );

})();