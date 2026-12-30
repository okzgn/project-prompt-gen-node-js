'use strict';

/**
 * Secret protection: files that exist to hold credentials are skipped, and
 * well-known token formats are redacted from everything else.
 * It is a safety net, not a scanner: it only knows the formats listed here.
 */

// Data formats only, so source files such as "credentials.ts" are still read.
const SECRET_FILES = [
    /^\.env(\..+)?$/i,
    /.\.env$/i,
    /^(credentials?|secrets?)(\.[\w-]+|[_-](prod|production|dev|development|staging|local|test))?\.(json|ya?ml|toml|xml)$/i,
    /^client[_-]secrets?.*\.json$/i,
    /^service[_-]?account.*\.json$/i,
    /-firebase-adminsdk-.*\.json$/i,
    /^local\.settings\.json$/i
];

// Committed on purpose to document which variables exist.
const ENV_TEMPLATE = /^\.env(\.[\w-]+)*\.(example|sample|template|dist)$/i;

const TOKENS = [
    ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY[A-Z ]*-----(?:\\[rn]|[A-Za-z0-9+/=:,.()\s-])*?-----END [A-Z ]*PRIVATE KEY[A-Z ]*-----/g],
    ['AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
    ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_\w{50,})\b/g],
    ['Google API key', /\bAIza[\w-]{35}(?![\w-])/g],
    ['Slack token', /\b(?:xox[abeoprs]|xapp)-[A-Za-z0-9-]{10,}/g],
    ['Stripe live key', /\b[rs]k_live_[A-Za-z0-9]{16,}\b/g],
    ['Anthropic API key', /\bsk-ant-[\w-]{20,}/g],
    ['OpenAI API key', /\bsk-(?:(?:proj|svcacct|admin)-[\w-]{40,}|[A-Za-z0-9]{40,}\b)/g],
    ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/g]
];

// The password part of a URL. Placeholders such as ${VAR}, <pass> or %s are left alone.
// The scheme length is bounded: unbounded, long dotted text takes quadratic time.
const URL_PASSWORD = /\b([a-z][a-z0-9+.-]{0,30}:\/\/[^\s:@/?#'"`]*:)(?![$<{%*])[^\s@/?#'"`]+(?=@)/gi;

function isSecretFile(name) {
    return !ENV_TEMPLATE.test(name) && SECRET_FILES.some(pattern => pattern.test(name));
}

/** @returns {{text: string, kinds: string[]}} The cleaned text and what was found in it. */
function redact(text) {
    const kinds = new Set();
    let out = text;

    for (const [kind, pattern] of TOKENS) {
        out = out.replace(pattern, () => {
            kinds.add(kind);
            return `[REDACTED ${kind}]`;
        });
    }
    out = out.replace(URL_PASSWORD, (match, prefix) => {
        kinds.add('password in URL');
        return `${prefix}[REDACTED]`;
    });

    return { text: out, kinds: Array.from(kinds) };
}

module.exports = { isSecretFile, redact };
