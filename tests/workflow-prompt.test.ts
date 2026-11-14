import { describe, it, expect } from 'vitest';
import { WORKFLOW_INSTRUCTIONS } from '../src/workflow-prompt';

describe('WORKFLOW_INSTRUCTIONS', () => {
  it('is a non-empty string', () => {
    expect(typeof WORKFLOW_INSTRUCTIONS).toBe('string');
    expect(WORKFLOW_INSTRUCTIONS.length).toBeGreaterThan(100);
  });

  it('tells Claude to read lines.notes as primary spec', () => {
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/notes/);
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/主要(な)?(仕様|spec)/);
  });

  it('tells Claude to use ask_question when uncertain', () => {
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/ask_question/);
  });

  it('describes the in-progress → add_comment → review dev flow', () => {
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/update_task_status/);
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/in-progress/);
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/add_comment/);
  });

  it('tells Claude to stop at review, not completed', () => {
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/review/);
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/completed/);
  });

  it('tells Claude that add_comment no longer changes status automatically', () => {
    expect(WORKFLOW_INSTRUCTIONS).toMatch(/add_comment.*ステータスを変更しません/);
  });
});
