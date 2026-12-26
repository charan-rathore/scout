import { useEffect, useRef, useState } from "react";
import type { FeedPost } from "@scout/contracts";
import { api, apiUrl, ScoutApiError } from "../lib/api";
import { businessHref, readFeedLocation } from "../lib/feed";
import { Avatar } from "./Avatar";
import { Bird } from "../landing/Bird";
import "../styles/feed.css";

const reducedMotion = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };

/**
 * The Scout feed (FEED-03): reels posted by their owners, one per screen, scrolled like any reel feed. `?b=<handle>` shows one
 * business's reels, `?post=<id>` opens at one post. The video plays only for the reel on screen (and loads only for it and its
 * neighbours), starts muted because phones require it, and never autoplays for people who asked their device for less motion.
 */
export function FeedScreen() {
  const where = useRef(readFeedLocation()).current;
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const list = useRef<HTMLOListElement>(null);
  const loadingMore = useRef(false);
  const reduced = useRef(reducedMotion()).current;

  useEffect(() => {
    const controller = new AbortController();
    const first = where.handle ? api.business(where.handle, controller.signal).then(({ posts }) => ({ posts, nextCursor: null })) : api.feed(undefined, controller.signal);
    first.then(
      ({ posts, nextCursor }) => {
        setPosts(posts);
        setCursor(nextCursor);
        setLoad({ kind: "ready" });
      },
      (e: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: "error", message: e instanceof ScoutApiError ? e.message : "The feed couldn’t load. Try again in a moment." });
      },
    );
    return () => controller.abort();
  }, [where]);

  // Open at the post the address asks for, once it is on the page.
  useEffect(() => {
    if (!where.post || load.kind !== "ready") return;
    document.getElementById(`post-${where.post}`)?.scrollIntoView({ block: "start" });
  }, [where.post, load.kind]);

  // The reel that fills most of the screen is the active one.
  useEffect(() => {
    const root = list.current;
    if (!root || !posts.length) return;
    const seen = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.index))),
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, [posts.length]);

  // Two reels before the end, fetch the next page.
  useEffect(() => {
    if (!cursor || loadingMore.current || active < posts.length - 2) return;
    loadingMore.current = true;
    api.feed(cursor).then(
      ({ posts: more, nextCursor }) => {
        setPosts((have) => [...have, ...more.filter((m) => !have.some((h) => h.id === m.id))]);
        setCursor(nextCursor);
      },
      () => undefined,
    ).finally(() => {
      loadingMore.current = false;
    });
  }, [active, cursor, posts.length]);

  const only = where.handle ? posts[0]?.business : undefined;
  return (
    <main className="feed">
      <h1 className="sr-only">{only ? `${only.name} on Scout` : "Scout feed"}</h1>
      <header className="feed-bar">
        <a className="feed-brand" href={only ? businessHref(only.handle) : "/"}>
          <Bird size={28} />
          {only ? `← ${only.name}` : "Scout feed"}
        </a>
        <a className="text-link feed-signin" href="/app/sign-in">Sign in</a>
      </header>
      {load.kind === "loading" && <p className="feed-note" role="status">Loading reels…</p>}
      {load.kind === "error" && <p className="feed-note" role="alert">{load.message}</p>}
      {load.kind === "ready" && posts.length === 0 && (
        <div className="feed-empty">
          <h2>No reels here yet.</h2>
          <p>Reels show up here when their owners post them. Make one from what your customers already say about your shop.</p>
          <a className="btn btn-primary" href="/app/sign-in">Make a reel</a>
        </div>
      )}
      {posts.length > 0 && (
        <ol className="feed-list" ref={list} tabIndex={0} aria-label="Reels, scroll or use the arrow keys">
          {posts.map((post, i) => (
            <Reel key={post.id} post={post} index={i} active={i === active} near={Math.abs(i - active) <= 1} muted={muted} reduced={reduced} onSound={() => setMuted((m) => !m)} />
          ))}
        </ol>
      )}
    </main>
  );
}

function Reel({ post, index, active, near, muted, reduced, onSound }: { post: FeedPost; index: number; active: boolean; near: boolean; muted: boolean; reduced: boolean; onSound: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.muted = muted;
    if (active && !reduced && !paused) void v.play().catch(() => undefined);
    else v.pause();
  }, [active, muted, reduced, paused, near]);
  useEffect(() => setPaused(false), [active]);

  return (
    <li id={`post-${post.id}`} data-index={index} className="reel">
      <article aria-label={`${post.business.name}: ${post.caption}`}>
        {near ? (
          <video ref={video} src={apiUrl(post.videoPath)} poster={apiUrl(post.posterPath)} loop muted playsInline controls={reduced} preload={active ? "auto" : "metadata"} />
        ) : (
          <img src={apiUrl(post.posterPath)} alt="" width={360} height={640} loading="lazy" />
        )}
        {!reduced && <button type="button" className="reel-hit" aria-label={paused ? "Play this reel" : "Pause this reel"} onClick={() => setPaused((p) => !p)} />}
        <div className="reel-meta">
          <a className="reel-who" href={businessHref(post.business.handle)}>
            <Avatar business={post.business} size="sm" />
            <span>
              <strong>{post.business.name}</strong>
              <small>@{post.business.handle}</small>
            </span>
          </a>
          <p>{post.caption}</p>
          {post.replay && <span className="chip">Replay: sample data</span>}
          <a className="btn btn-primary" href="/app/sign-in">Make your reel</a>
        </div>
        {!reduced && (
          <button type="button" className="reel-sound" aria-pressed={!muted} aria-label={muted ? "Sound off" : "Sound on"} onClick={onSound}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
              <path d={muted ? "M16 9.5l5 5m0-5l-5 5" : "M16 9a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11"} />
            </svg>
          </button>
        )}
      </article>
    </li>
  );
}
