#!/usr/bin/env node

import crypto from "node:crypto";

const rawBaseUrl = process.env.SMOKE_BASE_URL ?? process.env.APP_BASE_URL ?? "";
const baseUrl = rawBaseUrl.trim().replace(/\/+$/, "");
const bypassSecret = process.env.VERCEL_BYPASS_SECRET ?? "";

// When the site is behind the "under construction" gate (src/proxy.ts), every
// path 307-redirects to /construction unless the request carries the access
// cookie. Compute that cookie from the shared password so the smoke test can
// pass the gate. Mirrors constructionToken() in the login route / proxy.
const constructionPassword = (process.env.CONSTRUCTION_PASSWORD ?? "").trim();
const constructionCookie = constructionPassword
  ? `pt_construction_access=${crypto
      .createHash("sha256")
      .update(`plainterms-construction:${constructionPassword}`)
      .digest("base64url")}`
  : "";

function fail(message) {
  throw new Error(message);
}

function assert(condition, message) {
  if (!condition) fail(message);
}

function short(value, max = 280) {
  if (typeof value !== "string") return "";
  return value.length > max ? `${value.slice(0, max)}...` : value;
}

async function readBody(res) {
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  const text = await res.text();
  return text;
}

function logStep(message) {
  process.stdout.write(`${message}\n`);
}

async function request(path, init = {}) {
  const url = `${baseUrl}${path}`;
  const headers = {
    "user-agent": "plainterms-smoke-funnel/1.0",
    ...(bypassSecret ? { "x-vercel-protection-bypass": bypassSecret } : {}),
    ...(constructionCookie ? { cookie: constructionCookie } : {}),
    ...(init.headers ?? {}),
  };
  return fetch(url, {
    ...init,
    headers,
    redirect: "manual",
  });
}

async function main() {
  assert(baseUrl, "Missing SMOKE_BASE_URL (or APP_BASE_URL).");
  assert(/^https?:\/\//.test(baseUrl), `SMOKE_BASE_URL must be absolute. Received: ${baseUrl}`);

  logStep(`Smoke target: ${baseUrl}`);
  if (constructionCookie) {
    logStep("Construction gate password detected — sending access cookie.");
  }

  logStep("1) GET / (app-first workspace)");
  const homePage = await request("/");
  assert(homePage.ok, `GET / failed (${homePage.status})`);
  const homeHtml = await homePage.text();
  assert(homeHtml.includes("Drop a contract or lease here"), "Home page is missing the upload workspace.");

  logStep("2) POST /api/upload-url");
  const timestamp = Date.now();
  const filename = `smoke-${timestamp}.pdf`;
  const uploadUrlRes = await request("/api/upload-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      filename,
      contentType: "application/pdf",
    }),
  });
  assert(uploadUrlRes.ok, `POST /api/upload-url failed (${uploadUrlRes.status})`);
  const uploadUrlJson = await readBody(uploadUrlRes);
  assert(typeof uploadUrlJson === "object" && uploadUrlJson, "upload-url response was not JSON.");
  assert(typeof uploadUrlJson.uploadUrl === "string", "upload-url response missing uploadUrl.");
  assert(typeof uploadUrlJson.objectKey === "string", "upload-url response missing objectKey.");

  logStep("3) PUT signed S3 uploadUrl");
  const pdfBytes = Buffer.from(
    "%PDF-1.4\n1 0 obj\n<<>>\nendobj\nBT (This contract includes payment and termination terms.) Tj ET\n%%EOF\n",
    "utf8"
  );
  const uploadFileRes = await fetch(uploadUrlJson.uploadUrl, {
    method: "PUT",
    headers: {
      "content-type": "application/pdf",
    },
    body: new File([pdfBytes], filename, { type: "application/pdf" }),
    redirect: "manual",
  });
  if (!uploadFileRes.ok) {
    const body = await readBody(uploadFileRes);
    fail(`PUT signed uploadUrl failed (${uploadFileRes.status}): ${short(JSON.stringify(body))}`);
  }

  logStep("4) POST /api/precheck");
  const precheckRes = await request("/api/precheck", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      objectKey: uploadUrlJson.objectKey,
      filename,
      contentType: "application/pdf",
      size: pdfBytes.length,
    }),
  });
  if (!precheckRes.ok) {
    const body = await readBody(precheckRes);
    fail(`POST /api/precheck failed (${precheckRes.status}): ${short(JSON.stringify(body))}`);
  }
  const precheckJson = await readBody(precheckRes);
  assert(typeof precheckJson === "object" && precheckJson, "precheck response was not JSON.");
  assert(typeof precheckJson.precheckToken === "string", "precheck response missing precheckToken.");

  logStep("4b) POST /api/analyze without signing in (expect 401)");
  const analyzeRes = await request("/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      objectKey: uploadUrlJson.objectKey,
      filename,
      contentType: "application/pdf",
      size: pdfBytes.length,
      precheckToken: precheckJson.precheckToken,
    }),
  });
  assert(analyzeRes.status === 401, `POST /api/analyze should require sign-in, got ${analyzeRes.status}`);

  logStep("5) POST /api/checkout");
  const checkoutRes = await request("/api/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      objectKey: uploadUrlJson.objectKey,
      filename,
      contentType: "application/pdf",
      size: pdfBytes.length,
      precheckToken: precheckJson.precheckToken,
    }),
  });
  if (!checkoutRes.ok) {
    const body = await readBody(checkoutRes);
    fail(`POST /api/checkout failed (${checkoutRes.status}): ${short(JSON.stringify(body))}`);
  }
  const checkoutJson = await readBody(checkoutRes);
  assert(typeof checkoutJson === "object" && checkoutJson, "checkout response was not JSON.");
  assert(typeof checkoutJson.checkoutSessionId === "string", "checkout response missing checkoutSessionId.");
  assert(typeof checkoutJson.checkoutUrl === "string", "checkout response missing checkoutUrl.");

  logStep("6) POST /api/checkout/verify (expect unpaid)");
  const verifyRes = await request("/api/checkout/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sessionId: checkoutJson.checkoutSessionId }),
  });

  if (verifyRes.status === 409) {
    const verifyBody = await readBody(verifyRes);
    logStep(`checkout/verify returned expected 409 unpaid: ${short(JSON.stringify(verifyBody), 180)}`);
    logStep("Smoke funnel passed.");
    return;
  }

  if (verifyRes.status === 200) {
    const verifyJson = await readBody(verifyRes);
    assert(typeof verifyJson === "object" && verifyJson, "verify response was not JSON.");
    assert(typeof verifyJson.resultId === "string", "verify response missing resultId.");
    assert(typeof verifyJson.accessKey === "string", "verify response missing accessKey.");
    logStep(`checkout/verify returned 200 with resultId=${verifyJson.resultId}`);

    const resultRes = await request(
      `/api/result/${encodeURIComponent(verifyJson.resultId)}?k=${encodeURIComponent(verifyJson.accessKey)}`
    );
    assert(
      resultRes.status === 200 || resultRes.status === 202,
      `GET /api/result/${verifyJson.resultId} failed (${resultRes.status})`
    );
    logStep(`Result status after verify: ${resultRes.status}`);
    logStep("Smoke funnel passed.");
    return;
  }

  const verifyBody = await readBody(verifyRes);
  fail(`POST /api/checkout/verify unexpected status (${verifyRes.status}): ${short(JSON.stringify(verifyBody))}`);
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  process.stderr.write(`Smoke funnel failed: ${message}\n`);
  process.exit(1);
});
