"use client";

import { usePersistentState } from "@/hooks/usePersistentState";
import { STORAGE_KEYS } from "@/lib/constants";
import {
  DEFAULT_TASK_TAG_META_WITH_IDS,
  taskTagMeta,
  type TaskTagMeta,
} from "@/lib/sessions";

export function useTaskTags() {
  const [storedTags, setTags] = usePersistentState<TaskTagMeta[]>(
    STORAGE_KEYS.taskTags,
    DEFAULT_TASK_TAG_META_WITH_IDS,
  );
  const tags = Array.isArray(storedTags)
    ? storedTags
    : DEFAULT_TASK_TAG_META_WITH_IDS;

  const getMeta = (id: string) => taskTagMeta(id, tags);

  return { tags, setTags, getMeta };
}
