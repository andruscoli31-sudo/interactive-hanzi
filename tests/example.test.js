import { describe, it, expect } from 'vitest';
import { APP_NAME } from '../src/version.js';

describe('setup', () => {
  it('il test runner funziona', () => {
    expect(APP_NAME).toBe('Interactive Hanzi');
  });
});
