import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";

import { subscribeLikedByMe, type CommunityPost, type Me } from "@/lib/community";
import { subscribeUserProfile, type UserProfile } from "@/lib/user-profile";

/** The signed-in reader plus their public profile (name, photo, emoji). */
export function useMe(user: User): Me {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  useEffect(() => subscribeUserProfile(user.uid, setProfile), [user.uid]);
  return useMemo(() => ({ user, profile }), [user, profile]);
}

/** Which of the posts on screen this reader liked. */
export function useLiked(posts: CommunityPost[] | null, uid: string): Set<string> {
  const [liked, setLiked] = useState<Set<string>>(new Set());
  const ids = useMemo(() => (posts ?? []).map((p) => p.id).join(","), [posts]);
  useEffect(() => subscribeLikedByMe(ids ? ids.split(",") : [], uid, setLiked), [ids, uid]);
  return liked;
}
