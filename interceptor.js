/**
 * Student AI Helper - Network Interceptor (Stealth Mode)
 * Passive interceptor running in MAIN world without DOM pollution or console logging.
 */
(() => {
    const EVENT_KEY = "__EVT_MSG_DISPATCH__";

    function isAssignmentPayload(json, url = "") {
        if (!json || typeof json !== "object") {
            return false;
        }

        // Ưu tiên cao nhất: API đề bài Onluyen
        if (url && (url.includes("/assignment/doing/") || url.includes("/school-online/assignment/"))) {
            return true;
        }

        const dataObj = json.data && typeof json.data === "object" ? json.data : json;
        if (dataObj && dataObj.assignId && (Array.isArray(dataObj.data) || Array.isArray(dataObj.questions))) {
            return true;
        }

        const items = Array.isArray(dataObj.data)
            ? dataObj.data
            : Array.isArray(dataObj)
                ? dataObj
                : Array.isArray(dataObj.questions)
                    ? dataObj.questions
                    : null;

        if (items && items.length > 0) {
            return items.some(item => {
                return (
                    (item && item.typeData === 0 && item.dataStandard) ||
                    (item && item.dataStandard) ||
                    (item && item.typeData === 1 && item.dataMaterial) ||
                    (item && (item.question || item.contentHtml || item.questionHtml)) ||
                    (item && Array.isArray(item.options))
                );
            });
        }

        return false;
    }

    function relayPayload(json, info = {}) {
        try {
            const reqId = "req_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7);
            window.postMessage({
                _key: EVENT_KEY,
                payload: json,
                meta: {
                    id: reqId,
                    url: info.url || "",
                    method: (info.method || "GET").toUpperCase(),
                    timestamp: Date.now()
                }
            }, "*");
        } catch (_) {}
    }

    // 1. Hook window.fetch thụ động
    if (typeof window.fetch === "function") {
        const nativeFetch = window.fetch;
        window.fetch = async function (...args) {
            const res = await nativeFetch.apply(this, args);
            try {
                let reqUrl = "";
                let reqMethod = "GET";
                if (typeof args[0] === "string") {
                    reqUrl = args[0];
                } else if (args[0] && typeof args[0].url === "string") {
                    reqUrl = args[0].url;
                }
                if (args[1] && args[1].method) {
                    reqMethod = args[1].method;
                } else if (args[0] && args[0].method) {
                    reqMethod = args[0].method;
                }

                const clone = res.clone();
                clone.json().then(json => {
                    if (isAssignmentPayload(json, reqUrl)) {
                        relayPayload(json, { url: reqUrl, method: reqMethod });
                    }
                }).catch(() => {});
            } catch (_) {}
            return res;
        };
    }

    // 2. Hook XMLHttpRequest thụ động
    if (typeof window.XMLHttpRequest === "function") {
        const nativeOpen = XMLHttpRequest.prototype.open;
        const nativeSend = XMLHttpRequest.prototype.send;

        XMLHttpRequest.prototype.open = function (...args) {
            try {
                this._sah_method = args[0] || "GET";
                this._sah_url = args[1] || "";
            } catch (_) {}
            return nativeOpen.apply(this, args);
        };

        XMLHttpRequest.prototype.send = function (...args) {
            this.addEventListener("load", function () {
                try {
                    if (this.responseType === "" || this.responseType === "text" || this.responseType === "json") {
                        let json = null;
                        if (this.responseType === "json" && typeof this.response === "object") {
                            json = this.response;
                        } else if (typeof this.responseText === "string") {
                            const text = this.responseText.trim();
                            if (text.startsWith("{") || text.startsWith("[")) {
                                json = JSON.parse(text);
                            }
                        }

                        if (json && isAssignmentPayload(json, this._sah_url || "")) {
                            relayPayload(json, {
                                url: this._sah_url || "",
                                method: this._sah_method || "GET"
                            });
                        }
                    }
                } catch (_) {}
            });
            return nativeSend.apply(this, args);
        };
    }
})();
