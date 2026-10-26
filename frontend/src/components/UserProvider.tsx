"use client";

import { createContext, useContext, useState } from "react";

import type { Profile } from "@/lib/types";

interface UserContextValue {
  userId: string;
  email: string | null;
  profile: Profile | null;
  isAdmin: boolean;
  setProfile: (p: Profile) => void;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ userId, email, initialProfile, children }: {
  userId: string; email: string | null; initialProfile: Profile | null; children: React.ReactNode;
}) {
  const [profile, setProfile] = useState(initialProfile);
  return (
    <UserContext.Provider value={{ userId, email, profile, isAdmin: profile?.role === "admin", setProfile }}>
      {children}
    </UserContext.Provider>
  );
}

export function useUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error("useUser must be used inside UserProvider");
  return ctx;
}
