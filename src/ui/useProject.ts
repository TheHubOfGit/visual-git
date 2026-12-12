import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { loadRepository, loadWorkingState } from "../api";
import type { GitActionResult, GitRepositorySnapshot } from "../lib/types";

const PAGE_SIZE = 300;
const HISTORY_LIMIT = 5000;

type Loaded = (data: GitRepositorySnapshot, opening: boolean, headMoved: boolean, requested?: string) => void;

export function useProject(onLoaded: Loaded) {
  const [snapshot, setSnapshot] = useState<GitRepositorySnapshot | null>(null);
  const [maxCount, setMaxCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [checking, setChecking] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [openError, setOpenError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<GitActionResult | null>(null);
  const generation = useRef(0);
  const active = useRef<GitRepositorySnapshot | null>(null);
  const writing = useRef(false);
  const fetching = useRef(false);
  const statusRequest = useRef<AbortController | null>(null);

  const fetchProject = useCallback(async (target: string, count: number, mode: "open" | "refresh" | "older", requested?: string) => {
    if (!target.trim() || writing.current) return;
    const sequence = ++generation.current;
    statusRequest.current?.abort();
    fetching.current = true;
    const opening = mode === "open";
    setLoading(opening);
    setLoadingMore(mode === "older");
    setChecking(mode === "refresh");
    if (opening) setOpenError("");
    try {
      const data = await loadRepository(target.trim(), count);
      if (sequence !== generation.current) return;
      const prev = active.current;
      const moved = prev?.head !== data.head || prev.currentBranch !== data.currentBranch;
      active.current = data;
      setSnapshot(data);
      setMaxCount(count);
      setLastChecked(new Date());
      setError("");
      if (opening) setNotice(null);
      onLoaded(data, opening, moved, requested);
    } catch (err) {
      if (sequence !== generation.current) return;
      if (opening) setOpenError(err instanceof Error ? err.message : "Could not open that folder.");
      else setError("Could not refresh this project. Check the folder and try again.");
    } finally {
      if (sequence === generation.current) {
        fetching.current = false;
        setLoading(false);
        setLoadingMore(false);
        setChecking(false);
      }
    }
  }, [onLoaded]);

  const openRepository = useCallback((path: string) => fetchProject(path, PAGE_SIZE, "open"), [fetchProject]);

  function refresh() {
    if (snapshot && !fetching.current && !writing.current) return fetchProject(snapshot.path, maxCount, "refresh");
  }

  function loadMore() {
    if (snapshot && !fetching.current && maxCount < HISTORY_LIMIT) {
      return fetchProject(snapshot.path, Math.min(HISTORY_LIMIT, maxCount + PAGE_SIZE), "older");
    }
  }

  async function checkStatus(): Promise<boolean> {
    if (!snapshot || fetching.current || writing.current) return false;
    statusRequest.current?.abort();
    const controller = new AbortController();
    statusRequest.current = controller;
    try {
      const state = await loadWorkingState(snapshot.path, controller.signal);
      if (controller.signal.aborted) return false;
      if (state.head !== snapshot.head || state.currentBranch !== snapshot.currentBranch) {
        await refresh();
        return false;
      }
      setLastChecked(new Date());
      setError("");
      if (state.status.version === snapshot.status.version) return true;
      const updated = { ...snapshot, ...state };
      active.current = updated;
      setSnapshot(updated);
      setNotice(null);
      return false;
    } catch {
      if (controller.signal.aborted) return false;
      const message = "Could not check for changes. Refresh before saving.";
      setError(message);
      throw new Error(message);
    } finally {
      if (statusRequest.current === controller) statusRequest.current = null;
    }
  }

  // Watch Git metadata immediately. Ordinary editor saves do not touch .git, so
  // check only the working state while visible, and again on return to the app.
  const onGitChange = useEffectEvent(() => void refresh());
  const onFileCheck = useEffectEvent(() => {
    if (document.visibilityState !== "hidden" && !statusRequest.current) void checkStatus().catch(() => {});
  });
  useEffect(() => {
    const path = snapshot?.path;
    if (!path) return;
    const stream = typeof EventSource === "undefined" ? null : new EventSource(`/api/watch?path=${encodeURIComponent(path)}`);
    stream?.addEventListener("open", () => setLiveConnected(true));
    stream?.addEventListener("changed", () => onGitChange());
    stream?.addEventListener("error", () => setLiveConnected(false));
    const check = () => onFileCheck();
    const timer = window.setInterval(check, 2500);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      stream?.close();
      setLiveConnected(false);
      statusRequest.current?.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [snapshot?.path]);

  async function runAction(run: () => Promise<GitActionResult>) {
    if (!snapshot || writing.current || fetching.current) throw new Error("The project is busy. Try again in a moment.");
    writing.current = true;
    statusRequest.current?.abort();
    let result: GitActionResult | undefined;
    try {
      result = await run();
      setNotice(result);
    } finally {
      writing.current = false;
      // A refused save can still have updated Git's selection. Recheck it on both paths.
      await fetchProject(snapshot.path, maxCount, "refresh", result?.hash);
    }
  }

  return {
    snapshot, openRepository, openError, clearOpenError: () => setOpenError(""),
    checking, lastChecked, refresh, checkStatus, loading, loadingMore, liveConnected, runAction, loadMore,
    canLoadMore: !!snapshot?.truncated && maxCount < HISTORY_LIMIT,
    error, notice, dismissNotice: () => setNotice(null)
  };
}
