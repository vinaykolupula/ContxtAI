/**
 * @fileoverview Unit Tests for Data Loss Prevention (DLP) Scrubber
 * Tests detection, masking, and precedence ordering across secret types including:
 * Anthropic vs OpenAI keys, AWS keys, Google Cloud keys, GitHub PATs, Database URLs,
 * JWT tokens, passwords, and user-configurable email address protection.
 */

import { describe, it, expect } from 'vitest';
import { scrubAndReport, scrubText } from '../src/engine/scrubber';

describe('Local Privacy Scrubber', () => {
  it('correctly distinguishes Anthropic keys from OpenAI keys without shadowing', () => {
    // Anthropic keys prefix with sk-ant- and must not be intercepted by generic sk-
    const anthropicKey = 'sk-ant-api03-abcdef1234567890abcdef1234567890abcdef1234567890abcdef';
    const openaiKey = 'sk-proj-abcdef1234567890abcdef1234567890abcdef';

    const text = `Anthropic: ${anthropicKey}\nOpenAI: ${openaiKey}`;
    const result = scrubAndReport(text);

    expect(result.scrubbedText).toContain('Anthropic: [MASKED_ANTHROPIC_KEY]');
    expect(result.scrubbedText).toContain('OpenAI: [MASKED_OPENAI_KEY]');
    expect(result.detections).toContain('1x ANTHROPIC_KEY');
    expect(result.detections).toContain('1x OPENAI_KEY');
  });

  it('masks AWS access keys and Google API keys', () => {
    const awsKey = 'AKIAIOSFODNN7EXAMPLE';
    const gcpKey = 'AIzaSyD-1234567890abcdefABCDEF_-12345';
    const text = `AWS: ${awsKey}, GCP: ${gcpKey}`;

    const scrubbed = scrubText(text);
    expect(scrubbed).toBe('AWS: [MASKED_AWS_KEY], GCP: [MASKED_GCP_KEY]');
  });

  it('masks GitHub personal access tokens (classic and fine-grained)', () => {
    const classicPat = 'ghp_1234567890abcdefghijklmnopqrstuvwxyz';
    const fineGrained = 'github_pat_11AAAAAAA01234567890_abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890';
    const text = `Classic: ${classicPat}\nFineGrained: ${fineGrained}`;

    const scrubbed = scrubText(text);
    expect(scrubbed).toContain('[MASKED_GITHUB_TOKEN]');
    expect(scrubbed).not.toContain(classicPat);
    expect(scrubbed).not.toContain(fineGrained);
  });

  it('masks Database URIs and JWT tokens', () => {
    const dbUrl = 'postgres://postgres:SuperSecret123@db.example.com:5432/production_db';
    const jwt = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const text = `Connect using: ${dbUrl} with token ${jwt}`;

    const scrubbed = scrubText(text);
    expect(scrubbed).toContain('[MASKED_DATABASE_URL]');
    expect(scrubbed).toContain('[MASKED_JWT_TOKEN]');
    expect(scrubbed).not.toContain('SuperSecret123');
  });

  it('masks explicit passwords but does not corrupt generic token sentences', () => {
    const text = 'password="MySecretPassword123"\nHere is a token budget of 4000 tokens for the prompt.';
    const scrubbed = scrubText(text);

    expect(scrubbed).toContain('password="[MASKED_PASSWORD]"');
    // Ensure English words like "tokens" are not erroneously redacted
    expect(scrubbed).toContain('token budget of 4000 tokens');
  });

  it('respects maskEmails option', () => {
    const text = 'Contact me at author@contxtai.com';
    
    // Default masks emails for privacy
    expect(scrubText(text)).toBe('Contact me at [MASKED_EMAIL]');

    // When maskEmails is false, preserves contact email addresses
    expect(scrubText(text, { maskEmails: false })).toBe('Contact me at author@contxtai.com');
  });
});
