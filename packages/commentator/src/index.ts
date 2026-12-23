import type {
  Commentator,
  CreateCommentator,
  GameEvent,
} from "@phone-arena/contract";

/**
 * M1 stub implementation of createCommentator.
 * Developer B replaces this with the real LLM commentator.
 */
export const createCommentator: CreateCommentator = ({
  say: _say,
}): Commentator => {
  return {
    handle(_event: GameEvent): void {
      // M1 stub: no-op until Developer B implements commentary.
    },
    stop(): void {
      // M1 stub: no-op.
    },
  };
};
