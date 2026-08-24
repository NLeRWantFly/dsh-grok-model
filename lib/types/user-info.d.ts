/** Per-repo character cap applied to git status at render time (Grok Build). */
export declare const GIT_STATUS_CHARACTER_LIMIT = 10000;
export declare const USER_INFO_DATE_MARKER = "Today's date:";
export declare function resolveShellDisplay(): string;
export declare function formatTodayLocal(now?: Date): string;
export declare function constructUserInfo(input: {
    os: string;
    shell: string;
    cwd: string;
    today: string;
}): string;
export declare function normalizeGitStatus(status: string): string | undefined;
export declare function formatVcsStatusBlock(status: string, kind: 'git' | 'jj'): string;
export declare function computeVcsStatusBlock(cwd: string, timeoutMs?: number): Promise<string | undefined>;
export declare function buildGrokBuildPrefix(cwd: string): Promise<string>;
