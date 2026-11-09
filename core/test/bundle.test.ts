/**
 * @fileoverview Unit Tests for Bundle Serialization & Schema Validation
 * Validates error handling for corrupted/malformed JSON strings, missing required attributes,
 * and verifies successful profile reconstruction and database persistence.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { importBundle, exportBundle } from '../src/index';
import * as idb from '../src/store/indexeddb';

describe('Bundle Import and Export Validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects malformed non-JSON strings', async () => {
    // Should throw a syntax error when passed arbitrary unparseable text
    await expect(importBundle('not valid json')).rejects.toThrow('Invalid JSON');
  });

  it('rejects JSON missing required fields or name', async () => {
    // Should fail schema assertion when fundamental attributes like `name` or `fields` are omitted
    await expect(importBundle('{"id": "test"}')).rejects.toThrow('Invalid bundle schema');
  });

  it('safely parses valid bundle JSON and assigns defaults', async () => {
    // Mock saveBundle and loadBundle to isolate unit test from actual IndexedDB browser runtime
    vi.spyOn(idb, 'loadBundle').mockRejectedValue(new Error('not found'));
    const saveSpy = vi.spyOn(idb, 'saveBundle').mockResolvedValue(undefined);

    const validJson = JSON.stringify({
      id: 'bundle-123',
      name: 'Test Profile',
      fields: [
        { id: 'f1', label: 'Guidelines', content: 'Be concise', weight: 8, tags: ['general'] }
      ]
    });

    const bundle = await importBundle(validJson);
    expect(bundle.id).toBe('bundle-123');
    expect(bundle.name).toBe('Test Profile');
    expect(bundle.fields.length).toBe(1);
    expect(bundle.fields[0].label).toBe('Guidelines');
    expect(saveSpy).toHaveBeenCalledTimes(1);
  });
});
