sap.ui.define([], function () {
    "use strict";

    /*
     * ErrorParser – turns any backend or runtime error into one shape: [{ type, message }].
     * type is "error", "network" or "timeout". parse() never throws and always returns at least one entry.
     *
     * Supported inputs:
     *  - Error objects (e.g. the rejection of an OData V4 request): their message is used as is
     *  - OData V4 JSON body  { error: { message, details: [{ message }] } }
     *  - OData V2 JSON body  { error: { message: { value }, innererror: { errordetails: [{ message }] } } }
     *  - XML / HTML bodies   (<message>…</message>, else <title>…</title>, else the plain text)
     *  - XHR-like objects    { status, statusText, responseText }
     *  - plain strings and anything else (converted with String())
     */

    function entry(sType, sMessage) { return { type: sType, message: sMessage }; }

    function typeOf(o) {
        if (!o || typeof o !== "object") { return "error"; }
        var sText = String(o.statusText || o.name || "").toLowerCase();
        if (sText.indexOf("timeout") > -1) { return "timeout"; }
        if (o.status === 0) { return "network"; }
        return "error";
    }

    function decodeXml(s) {
        return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"")
            .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
    }

    /* Messages of a parsed JSON error body (V4 or V2 format); [] if the format is unknown. */
    function fromJson(oBody) {
        var oErr = oBody && oBody.error;
        if (!oErr) { return []; }
        var sMain = oErr.message && typeof oErr.message === "object" ? oErr.message.value : oErr.message;
        var aDetails = oErr.details ||
            (oErr.innererror && oErr.innererror.errordetails) || [];
        var aMessages = sMain ? [String(sMain)] : [];
        aDetails.forEach(function (d) {
            var s = d && (typeof d.message === "object" ? d.message && d.message.value : d.message);
            if (s && aMessages.indexOf(String(s)) === -1) { aMessages.push(String(s)); }
        });
        return aMessages;
    }

    /* Messages from an XML or HTML body; [] if nothing readable is found. */
    function fromMarkup(s) {
        var aMessages = [];
        var re = /<(?:\w+:)?message[^>]*>([\s\S]*?)<\/(?:\w+:)?message>/gi, m;
        while ((m = re.exec(s)) !== null) {
            var sMsg = decodeXml(m[1].trim());
            if (sMsg && aMessages.indexOf(sMsg) === -1) { aMessages.push(sMsg); }
        }
        if (aMessages.length) { return aMessages; }
        var t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(s);
        if (t && t[1].trim()) { return [decodeXml(t[1].trim())]; }
        var sText = decodeXml(s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
        return sText ? [sText] : [];
    }

    /* Messages from a raw response body (JSON, XML/HTML or plain text). */
    function fromBody(s) {
        var sBody = String(s).trim();
        if (!sBody) { return []; }
        if (sBody.charAt(0) === "{") {
            try {
                var a = fromJson(JSON.parse(sBody));
                if (a.length) { return a; }
            } catch (e) { /* not JSON, fall through */ }
        }
        if (sBody.charAt(0) === "<") { return fromMarkup(sBody); }
        return [sBody];
    }

    function parseUnsafe(vError) {
        if (typeof vError === "string") {
            return fromBody(vError).map(entry.bind(null, "error"));
        }
        if (vError && typeof vError === "object") {
            var sType = typeOf(vError);
            // Error objects (incl. OData V4 request errors) carry the final text in message: show it as before.
            if (typeof vError.message === "string" && vError.message) {
                return [entry(sType, vError.message)];
            }
            if (typeof vError.responseText === "string") {
                var aBody = fromBody(vError.responseText);
                if (aBody.length) { return aBody.map(entry.bind(null, sType)); }
                if (vError.statusText) { return [entry(sType, String(vError.statusText))]; }
            }
            var aJson = fromJson(vError);
            if (aJson.length) { return aJson.map(entry.bind(null, sType)); }
        }
        return [];
    }

    /*
     * Returns [{ type, message }] for any input. When no message can be found, the input converted
     * with String() is used, so the text is never empty.
     */
    function parse(vError) {
        var aResult;
        try {
            aResult = parseUnsafe(vError);
        } catch (e) {
            aResult = [];
        }
        if (!aResult.length) {
            var sFallback;
            try { sFallback = String(vError); } catch (e) { sFallback = "Unknown error"; }
            aResult = [entry("error", sFallback)];
        }
        return aResult;
    }

    return { parse: parse };
});
