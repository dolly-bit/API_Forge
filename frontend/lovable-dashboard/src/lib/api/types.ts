export type Role = "USER" | "ADMIN";
export interface User { id: string; email: string; displayName: string; role: Role | string }
export interface AuthResponse { accessToken: string; tokenType: string; expiresIn: number; user: User }
export interface Application { id: string; name: string; description: string | null; status: string; createdAt: string }
export interface ApiKeySummary { id: string; name: string; keyPrefix: string; status: string; expiresAt: string | null; lastUsedAt: string | null; createdAt: string }
export interface CreatedApiKey { id: string; name: string; keyPrefix: string; apiKey: string; expiresAt: string | null; createdAt: string }
export interface Upstream { id: string; applicationId: string; name: string; baseUrl: string; status: string; createdAt: string; updatedAt: string }
export interface ApiRoute { id: string; applicationId: string; upstreamId: string; routeKey: string; httpMethod: string; upstreamPathPrefix: string | null; status: string; createdAt: string; updatedAt: string }
export interface Plan { id: string; code: string; name: string; monthlyRequestLimit: number }
export interface Subscription { id: string; applicationId: string; planCode: string; planName: string; monthlyRequestLimit: number; status: string; periodStart: string; periodEnd: string }
export interface UsageSummary { consumed: number; limit: number; remaining: number; periodStart: string; resetsOn: string }
export interface UsageEvent { id: string; apiKeyId: string; routeId: string; method: string; routeKey: string; requestedAt: string; state: string; responseStatus: number | null; durationMs: number | null; completedAt: string | null }
export interface UsageEventsPage { content: UsageEvent[]; page: number; size: number; totalElements: number; totalPages: number }
export interface AnalyticsSummary { totalRequests: number; successfulRequests: number; failedRequests: number; interruptedRequests: number; pendingRequests: number; unclassifiedRequests: number; successRatePercent: number; errorRatePercent: number; from: string; to: string }
export interface AnalyticsLatency { sampleCount: number; averageMs: number | null; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null; from: string; to: string }
export interface AnalyticsRoute { routeId: string; routeKey: string; method: string; requestCount: number; successfulRequests: number; failedRequests: number; interruptedRequests: number; averageMs: number | null; p95Ms: number | null }
export interface AnalyticsTimeBucket { bucketStart: string; totalRequests: number; successfulRequests: number; failedRequests: number; interruptedRequests: number; pendingRequests: number }

export interface ApiForgeClient {
  register(body: { email: string; displayName: string; password: string }): Promise<AuthResponse>;
  login(body: { email: string; password: string }): Promise<AuthResponse>;
  me(): Promise<User>;
  listApplications(): Promise<Application[]>;
  createApplication(body: { name: string; description?: string }): Promise<Application>;
  listKeys(appId: string): Promise<ApiKeySummary[]>;
  createKey(appId: string, body: { name: string; expiresAt?: string }): Promise<CreatedApiKey>;
  revokeKey(appId: string, keyId: string): Promise<void>;
  listUpstreams(appId: string): Promise<Upstream[]>;
  createUpstream(appId: string, body: { name: string; baseUrl: string }): Promise<Upstream>;
  setUpstreamStatus(appId: string, upstreamId: string, status: string): Promise<Upstream>;
  listRoutes(appId: string, upstreamId: string): Promise<ApiRoute[]>;
  createRoute(appId: string, upstreamId: string, body: { routeKey: string; httpMethod: string; upstreamPathPrefix?: string }): Promise<ApiRoute>;
  setRouteStatus(appId: string, upstreamId: string, routeId: string, status: string): Promise<ApiRoute>;
  listPlans(): Promise<Plan[]>;
  getSubscription(appId: string): Promise<Subscription>;
  assignPlan(appId: string, planCode: string): Promise<Subscription>;
  getUsage(appId: string): Promise<UsageSummary>;
  getUsageEvents(appId: string, page: number, size: number): Promise<UsageEventsPage>;
  getAnalyticsSummary(appId: string, from: string, to: string): Promise<AnalyticsSummary>;
  getAnalyticsLatency(appId: string, from: string, to: string): Promise<AnalyticsLatency>;
  getAnalyticsRoutes(appId: string, from: string, to: string): Promise<AnalyticsRoute[]>;
  getAnalyticsTimeseries(appId: string, from: string, to: string, granularity: "hour" | "day"): Promise<AnalyticsTimeBucket[]>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
