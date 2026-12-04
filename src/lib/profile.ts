let activeUser: string | null = null;

export function setActiveUser(id: string | null): void {
  activeUser = id;
}

export function activeUserId(): string | null {
  return activeUser;
}

export const userPrefix = (id: string) => `voxera:u:${id}:`;

export function scoped(key: string): string {
  return activeUser ? key.replace(/^voxera:/, userPrefix(activeUser)) : key;
}
