"use client";

import { useState, useEffect, useCallback } from "react";

// ============================================================================
// TYPES
// ============================================================================

// API Response types (matches backend structure)
interface ApiRecentCall {
  id: string;
  time: string;
  duration: number;
  status: string;
  summary_title: string | null;
}

interface ApiResponse {
  kai: {
    completed: number;
    completedWithVoicemails: number;
    voicemails: number;
    attempted: number;
    scheduled: number;
    successRate: number;
    avgDuration: number;
    humanRate: number;
  };
  calendly: {
    booked: number;
    fulfilled: number;
    sessions: Array<{
      name: string;
      time: string;
      utm_content: string | null;
      status: string;
    }>;
  };
  total: {
    fulfilled: number;
    okrTarget: number;
    okrDeadline: string;
  };
  recentCalls: ApiRecentCall[];
  dailyCalls: Record<string, number>;
  lastUpdated: string;
}

// Frontend display types
interface Call {
  id: string;
  timestamp: string;
  duration: number;
  status: "completed" | "voicemail" | "no_answer" | "busy" | "failed";
  contactName?: string;
  phoneNumber: string;
  calendlyBooked: boolean;
}

interface DashboardData {
  completedCalls: number;
  voicemails: number;
  successRate: number;
  avgCallDuration: number;
  calendlyBookings: number;
  totalFulfilled: number;
  targetGoal: number;
  projectedCompletion: number;
  recentCalls: Call[];
  lastUpdated: string;
}

// Transform API response to frontend format
function transformApiResponse(api: ApiResponse): DashboardData {
  const recentCalls: Call[] = api.recentCalls.map((call) => {
    // Determine status from API response
    let status: Call["status"] = "completed";
    const summaryLower = (call.summary_title || "").toLowerCase();
    if (summaryLower.includes("voicemail")) {
      status = "voicemail";
    } else if (call.status === "failed") {
      status = "failed";
    } else if (call.status !== "done") {
      status = "no_answer";
    }

    return {
      id: call.id,
      timestamp: call.time,
      duration: call.duration,
      status,
      phoneNumber: "Customer",
      calendlyBooked: false,
    };
  });

  // Calculate projected completion based on success rate and days remaining
  const now = new Date();
  const deadline = new Date("2026-03-31");
  const daysRemaining = Math.max(1, Math.ceil((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)));

  // Calculate daily average from dailyCalls
  const dailyCallValues = Object.values(api.dailyCalls);
  const avgDailyCompleted = dailyCallValues.length > 0
    ? dailyCallValues.reduce((a, b) => a + b, 0) / dailyCallValues.length
    : 0;

  // Project based on current rate
  const projectedAdditional = avgDailyCompleted * daysRemaining * (api.kai.successRate / 100);
  const projectedTotal = api.total.fulfilled + projectedAdditional;
  const projectedCompletion = Math.min(100, (projectedTotal / api.total.okrTarget) * 100);

  return {
    completedCalls: api.kai.completed,
    voicemails: api.kai.voicemails,
    successRate: api.kai.successRate,
    avgCallDuration: api.kai.avgDuration,
    calendlyBookings: api.calendly.booked,
    totalFulfilled: api.total.fulfilled,
    targetGoal: api.total.okrTarget,
    projectedCompletion,
    recentCalls,
    lastUpdated: api.lastUpdated,
  };
}

// ============================================================================
// CONSTANTS
// ============================================================================

const AUTH_KEY = "pearl_test_auth";
const DATA_CACHE_KEY = "pearl_dashboard_data";
const PASSWORD = "testrun";

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatTime(timestamp: string): string {
  const date = new Date(timestamp);
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

function formatDate(timestamp: string): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getProgressColor(percentage: number): string {
  if (percentage >= 80) return "#10b981"; // emerald-500
  if (percentage >= 50) return "#f59e0b"; // amber-500
  return "#ef4444"; // red-500
}

function getStatusColor(status: Call["status"]): string {
  switch (status) {
    case "completed":
      return "bg-emerald-100 text-emerald-700";
    case "voicemail":
      return "bg-amber-100 text-amber-700";
    case "no_answer":
      return "bg-slate-100 text-slate-600";
    case "busy":
      return "bg-orange-100 text-orange-700";
    case "failed":
      return "bg-red-100 text-red-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

function getStatusLabel(status: Call["status"]): string {
  switch (status) {
    case "completed":
      return "Completed";
    case "voicemail":
      return "Voicemail";
    case "no_answer":
      return "No Answer";
    case "busy":
      return "Busy";
    case "failed":
      return "Failed";
    default:
      return status;
  }
}

// ============================================================================
// ICONS (inline SVG components)
// ============================================================================

function PhoneIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.25 6.75c0 8.284 6.716 15 15 15h2.25a2.25 2.25 0 002.25-2.25v-1.372c0-.516-.351-.966-.852-1.091l-4.423-1.106c-.44-.11-.902.055-1.173.417l-.97 1.293c-.282.376-.769.542-1.21.38a12.035 12.035 0 01-7.143-7.143c-.162-.441.004-.928.38-1.21l1.293-.97c.363-.271.527-.734.417-1.173L6.963 3.102a1.125 1.125 0 00-1.091-.852H4.5A2.25 2.25 0 002.25 4.5v2.25z"
      />
    </svg>
  );
}

function VoicemailIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M21.75 9v.906a2.25 2.25 0 01-1.183 1.981l-6.478 3.488M2.25 9v.906a2.25 2.25 0 001.183 1.981l6.478 3.488m8.839 2.51l-4.66-2.51m0 0l-1.023-.55a2.25 2.25 0 00-2.134 0l-1.022.55m0 0l-4.661 2.51m16.5 1.615a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V8.844a2.25 2.25 0 011.183-1.98l7.5-4.04a2.25 2.25 0 012.134 0l7.5 4.04a2.25 2.25 0 011.183 1.98V19.5z"
      />
    </svg>
  );
}

function ChartIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
      />
    </svg>
  );
}

function ClockIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function CalendarIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5"
      />
    </svg>
  );
}

function CheckCircleIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
      />
    </svg>
  );
}

function RefreshIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99"
      />
    </svg>
  );
}

function LockIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
      />
    </svg>
  );
}

function SpinnerIcon({ className = "w-6 h-6" }: { className?: string }) {
  return (
    <svg
      className={`${className} animate-spin`}
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  );
}

// ============================================================================
// LOGIN COMPONENT
// ============================================================================

interface LoginFormProps {
  onLogin: () => void;
}

function LoginForm({ onLogin }: LoginFormProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError("");

    // Simulate a brief delay for UX
    await new Promise((resolve) => setTimeout(resolve, 300));

    if (password === PASSWORD) {
      localStorage.setItem(AUTH_KEY, "authenticated");
      onLogin();
    } else {
      setError("Incorrect password");
      setPassword("");
    }
    setIsLoading(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-8">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-2xl mb-4">
              <LockIcon className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-2xl font-bold text-slate-800">
              Pearl Dashboard
            </h1>
            <p className="text-slate-500 mt-2">Enter password to continue</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label
                htmlFor="password"
                className="block text-sm font-medium text-slate-700 mb-2"
              >
                Password
              </label>
              <input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none transition-all text-slate-800 placeholder-slate-400"
                placeholder="Enter password"
                autoFocus
                disabled={isLoading}
              />
              {error && (
                <p className="mt-2 text-sm text-red-600 flex items-center gap-1">
                  <span className="inline-block w-1 h-1 bg-red-500 rounded-full" />
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading || !password}
              className="w-full py-3 px-4 bg-gradient-to-r from-indigo-600 to-blue-600 text-white font-semibold rounded-xl hover:from-indigo-700 hover:to-blue-700 focus:ring-4 focus:ring-indigo-200 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
              {isLoading ? (
                <>
                  <SpinnerIcon className="w-5 h-5" />
                  Verifying...
                </>
              ) : (
                "Access Dashboard"
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-slate-400 text-sm mt-6">
          Pearl Test Run Dashboard
        </p>
      </div>
    </div>
  );
}

// ============================================================================
// PROGRESS RING COMPONENT
// ============================================================================

interface ProgressRingProps {
  progress: number; // 0-100
  projected: number; // 0-100
  current: number;
  target: number;
}

function ProgressRing({ progress, projected, current, target }: ProgressRingProps) {
  const [animatedProgress, setAnimatedProgress] = useState(0);
  const [animatedProjected, setAnimatedProjected] = useState(0);
  const [showTooltip, setShowTooltip] = useState(false);

  const size = 200;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnimatedProgress(progress);
      setAnimatedProjected(projected);
    }, 100);
    return () => clearTimeout(timer);
  }, [progress, projected]);

  const progressOffset = circumference - (animatedProgress / 100) * circumference;
  const projectedOffset = circumference - (animatedProjected / 100) * circumference;
  const progressColor = getProgressColor(progress);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <svg width={size} height={size} className="-rotate-90">
        {/* Background circle */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
          fill="none"
        />

        {/* Projected progress (yellow behind) */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="#fbbf24"
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={projectedOffset}
          className="transition-all ease-out"
          style={{ transitionDuration: "1000ms" }}
          opacity={0.4}
        />

        {/* Actual progress */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={progressColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={progressOffset}
          className="transition-all ease-out"
          style={{ transitionDuration: "1000ms" }}
        />
      </svg>

      {/* Center text */}
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="text-4xl font-bold transition-colors duration-500"
          style={{ color: progressColor }}
        >
          {Math.round(animatedProgress)}%
        </span>
        <span className="text-slate-500 text-sm mt-1">
          {current} of {target}
        </span>
      </div>

      {/* Tooltip */}
      {showTooltip && (
        <div className="absolute -bottom-20 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-xs rounded-lg px-3 py-2 whitespace-nowrap z-10 shadow-lg">
          <div className="mb-1">
            <span className="text-emerald-400">Actual:</span> {progress.toFixed(1)}%
            ({current} calls)
          </div>
          <div>
            <span className="text-amber-400">Projected:</span>{" "}
            {projected.toFixed(1)}% at current rate
          </div>
          <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-slate-800 rotate-45" />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// STAT CARD COMPONENT
// ============================================================================

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  tooltip: string;
  colorClass?: string;
}

function StatCard({
  title,
  value,
  subtitle,
  icon,
  tooltip,
  colorClass = "text-indigo-600",
}: StatCardProps) {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div
      className="relative bg-white rounded-xl border border-slate-200 p-5 hover:shadow-lg hover:border-slate-300 transition-all duration-200 cursor-default"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1">
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className={`text-2xl font-bold mt-1 ${colorClass}`}>{value}</p>
          {subtitle && (
            <p className="text-xs text-slate-400 mt-1">{subtitle}</p>
          )}
        </div>
        <div className={`${colorClass} opacity-60`}>{icon}</div>
      </div>

      {/* Tooltip */}
      {showTooltip && (
        <div className="absolute -top-12 left-1/2 -translate-x-1/2 bg-slate-800 text-white text-xs rounded-lg px-3 py-2 whitespace-nowrap z-10 shadow-lg max-w-xs">
          {tooltip}
          <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-slate-800 rotate-45" />
        </div>
      )}
    </div>
  );
}

// ============================================================================
// RECENT CALLS LIST
// ============================================================================

interface RecentCallsListProps {
  calls: Call[];
}

function RecentCallsList({ calls }: RecentCallsListProps) {
  if (calls.length === 0) {
    return (
      <div className="text-center py-12 text-slate-400">
        <PhoneIcon className="w-12 h-12 mx-auto mb-3 opacity-50" />
        <p>No recent calls</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-100">
      {calls.slice(0, 10).map((call) => (
        <div
          key={call.id}
          className="flex items-center justify-between py-3 px-4 hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-4">
            <div className="flex flex-col">
              <span className="text-sm font-medium text-slate-700">
                {call.contactName || call.phoneNumber}
              </span>
              <span className="text-xs text-slate-400">
                {formatDate(call.timestamp)} at {formatTime(call.timestamp)}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-500">
              {formatDuration(call.duration)}
            </span>
            <span
              className={`text-xs px-2 py-1 rounded-full font-medium ${getStatusColor(
                call.status
              )}`}
            >
              {getStatusLabel(call.status)}
            </span>
            {call.calendlyBooked && (
              <span className="text-xs px-2 py-1 rounded-full font-medium bg-indigo-100 text-indigo-700">
                Booked
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ============================================================================
// PROJECTIONS PANEL
// ============================================================================

interface ProjectionsPanelProps {
  data: DashboardData;
}

function ProjectionsPanel({ data }: ProjectionsPanelProps) {
  const remainingCalls = data.targetGoal - data.totalFulfilled;
  const estimatedCallsNeeded = data.successRate > 0
    ? Math.ceil(remainingCalls / (data.successRate / 100))
    : 0;
  const avgCallsPerDay = data.completedCalls > 0 ? data.completedCalls : 50; // Assume 50 if no data
  const estimatedDays = estimatedCallsNeeded > 0
    ? Math.ceil(estimatedCallsNeeded / avgCallsPerDay)
    : 0;

  return (
    <div className="p-6 space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-indigo-50 to-blue-50 rounded-xl p-5 border border-indigo-100">
          <p className="text-sm text-indigo-600 font-medium">Remaining to Goal</p>
          <p className="text-3xl font-bold text-indigo-700 mt-2">
            {remainingCalls.toLocaleString()}
          </p>
          <p className="text-xs text-indigo-500 mt-1">
            fulfilled calls needed
          </p>
        </div>

        <div className="bg-gradient-to-br from-amber-50 to-orange-50 rounded-xl p-5 border border-amber-100">
          <p className="text-sm text-amber-600 font-medium">Est. Calls Needed</p>
          <p className="text-3xl font-bold text-amber-700 mt-2">
            {estimatedCallsNeeded.toLocaleString()}
          </p>
          <p className="text-xs text-amber-500 mt-1">
            at {data.successRate.toFixed(1)}% success rate
          </p>
        </div>

        <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-xl p-5 border border-emerald-100">
          <p className="text-sm text-emerald-600 font-medium">Est. Days to Complete</p>
          <p className="text-3xl font-bold text-emerald-700 mt-2">
            {estimatedDays}
          </p>
          <p className="text-xs text-emerald-500 mt-1">
            at ~{avgCallsPerDay} calls/day
          </p>
        </div>
      </div>

      <div className="bg-slate-50 rounded-xl p-5 border border-slate-200">
        <h4 className="text-sm font-semibold text-slate-700 mb-3">
          Projection Assumptions
        </h4>
        <ul className="text-sm text-slate-600 space-y-2">
          <li className="flex items-start gap-2">
            <span className="text-indigo-500 mt-0.5">-</span>
            Current success rate: {data.successRate.toFixed(1)}% of calls result
            in fulfillment
          </li>
          <li className="flex items-start gap-2">
            <span className="text-indigo-500 mt-0.5">-</span>
            Projected completion: {data.projectedCompletion.toFixed(1)}% based
            on current trajectory
          </li>
          <li className="flex items-start gap-2">
            <span className="text-indigo-500 mt-0.5">-</span>
            Average call duration: {formatDuration(Math.round(data.avgCallDuration))}
          </li>
        </ul>
      </div>
    </div>
  );
}

// ============================================================================
// LOADING SPINNER
// ============================================================================

function LoadingSpinner() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
      <div className="text-center">
        <SpinnerIcon className="w-12 h-12 text-indigo-600 mx-auto" />
        <p className="mt-4 text-slate-600 font-medium">Loading dashboard...</p>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN DASHBOARD COMPONENT
// ============================================================================

function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<"calls" | "projections">("calls");
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async (forceRefresh = false) => {
    try {
      if (forceRefresh) {
        setIsRefreshing(true);
        // Trigger refresh endpoint
        await fetch("/api/refresh", { method: "POST" });
      }

      const response = await fetch("/api/data");
      if (!response.ok) {
        throw new Error("Failed to fetch data");
      }

      const apiData: ApiResponse = await response.json();
      // Transform API response to frontend format
      const newData = transformApiResponse(apiData);
      setData(newData);
      localStorage.setItem(DATA_CACHE_KEY, JSON.stringify(newData));
      setError(null);
    } catch (err) {
      console.error("Error fetching data:", err);

      // Try to load from cache
      const cached = localStorage.getItem(DATA_CACHE_KEY);
      if (cached) {
        setData(JSON.parse(cached));
        setError("Using cached data - live fetch failed");
      } else {
        // Use mock data for demo
        setData(getMockData());
        setError("Using demo data - API not available");
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // Try to load cached data first for faster initial render
    const cached = localStorage.getItem(DATA_CACHE_KEY);
    if (cached) {
      setData(JSON.parse(cached));
      setIsLoading(false);
    }

    // Then fetch fresh data
    fetchData();
  }, [fetchData]);

  const handleForceRefresh = () => {
    fetchData(true);
  };

  if (isLoading && !data) {
    return <LoadingSpinner />;
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600">Failed to load dashboard data</p>
          <button
            onClick={() => fetchData()}
            className="mt-4 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const progress = (data.totalFulfilled / data.targetGoal) * 100;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-blue-600 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-sm">P</span>
              </div>
              <h1 className="text-xl font-bold text-slate-800">
                Pearl Dashboard
                <span className="text-indigo-600 ml-2 text-sm font-normal">
                  Test Run
                </span>
              </h1>
            </div>

            <div className="flex items-center gap-4">
              {error && (
                <span className="text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded">
                  {error}
                </span>
              )}
              <span className="text-xs text-slate-400">
                Last updated: {new Date(data.lastUpdated).toLocaleTimeString()}
              </span>
              <button
                onClick={handleForceRefresh}
                disabled={isRefreshing}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <RefreshIcon
                  className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
                />
                {isRefreshing ? "Refreshing..." : "Force Refresh"}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Top Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
          {/* Progress Ring Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-8 flex flex-col items-center justify-center">
            <h2 className="text-lg font-semibold text-slate-700 mb-6">
              OKR Progress
            </h2>
            <ProgressRing
              progress={progress}
              projected={data.projectedCompletion}
              current={data.totalFulfilled}
              target={data.targetGoal}
            />
            <p className="text-sm text-slate-500 mt-6 text-center">
              Target: {data.targetGoal.toLocaleString()} fulfilled calls
            </p>
          </div>

          {/* Stats Grid */}
          <div className="lg:col-span-2 grid grid-cols-2 md:grid-cols-3 gap-4">
            <StatCard
              title="Completed Calls"
              value={data.completedCalls.toLocaleString()}
              subtitle="Human conversations only"
              icon={<PhoneIcon className="w-6 h-6" />}
              tooltip="Total calls where a human answered and conversation occurred"
              colorClass="text-indigo-600"
            />
            <StatCard
              title="Voicemails"
              value={data.voicemails.toLocaleString()}
              icon={<VoicemailIcon className="w-6 h-6" />}
              tooltip="Calls that went to voicemail - a message was left"
              colorClass="text-amber-600"
            />
            <StatCard
              title="Success Rate"
              value={`${data.successRate.toFixed(1)}%`}
              subtitle="Fulfilled / Total"
              icon={<ChartIcon className="w-6 h-6" />}
              tooltip="Percentage of completed calls that resulted in a successful outcome"
              colorClass="text-emerald-600"
            />
            <StatCard
              title="Avg Duration"
              value={formatDuration(Math.round(data.avgCallDuration))}
              subtitle="Minutes:Seconds"
              icon={<ClockIcon className="w-6 h-6" />}
              tooltip="Average length of completed calls (human conversations only)"
              colorClass="text-blue-600"
            />
            <StatCard
              title="Calendly Bookings"
              value={data.calendlyBookings.toLocaleString()}
              icon={<CalendarIcon className="w-6 h-6" />}
              tooltip="Number of calls where a Calendly meeting was scheduled"
              colorClass="text-purple-600"
            />
            <StatCard
              title="Total Fulfilled"
              value={data.totalFulfilled.toLocaleString()}
              subtitle={`of ${data.targetGoal.toLocaleString()} goal`}
              icon={<CheckCircleIcon className="w-6 h-6" />}
              tooltip="Total successful outcomes counting toward the OKR goal"
              colorClass="text-emerald-600"
            />
          </div>
        </div>

        {/* Bottom Tabs Section */}
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          {/* Tab Headers */}
          <div className="border-b border-slate-200">
            <div className="flex">
              <button
                onClick={() => setActiveTab("calls")}
                className={`px-6 py-4 text-sm font-medium transition-colors relative ${
                  activeTab === "calls"
                    ? "text-indigo-600"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Recent Calls
                {activeTab === "calls" && (
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600" />
                )}
              </button>
              <button
                onClick={() => setActiveTab("projections")}
                className={`px-6 py-4 text-sm font-medium transition-colors relative ${
                  activeTab === "projections"
                    ? "text-indigo-600"
                    : "text-slate-500 hover:text-slate-700"
                }`}
              >
                Projections
                {activeTab === "projections" && (
                  <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-indigo-600" />
                )}
              </button>
            </div>
          </div>

          {/* Tab Content */}
          <div className="min-h-[400px]">
            {activeTab === "calls" ? (
              <RecentCallsList calls={data.recentCalls} />
            ) : (
              <ProjectionsPanel data={data} />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

// ============================================================================
// MOCK DATA (for demo/development)
// ============================================================================

function getMockData(): DashboardData {
  const now = new Date();
  return {
    completedCalls: 342,
    voicemails: 128,
    successRate: 34.5,
    avgCallDuration: 185, // 3:05
    calendlyBookings: 47,
    totalFulfilled: 345,
    targetGoal: 1000,
    projectedCompletion: 42.5,
    lastUpdated: now.toISOString(),
    recentCalls: [
      {
        id: "1",
        timestamp: new Date(now.getTime() - 1000 * 60 * 5).toISOString(),
        duration: 245,
        status: "completed",
        contactName: "John Smith",
        phoneNumber: "+1 (555) 123-4567",
        calendlyBooked: true,
      },
      {
        id: "2",
        timestamp: new Date(now.getTime() - 1000 * 60 * 15).toISOString(),
        duration: 180,
        status: "completed",
        contactName: "Sarah Johnson",
        phoneNumber: "+1 (555) 234-5678",
        calendlyBooked: false,
      },
      {
        id: "3",
        timestamp: new Date(now.getTime() - 1000 * 60 * 25).toISOString(),
        duration: 45,
        status: "voicemail",
        phoneNumber: "+1 (555) 345-6789",
        calendlyBooked: false,
      },
      {
        id: "4",
        timestamp: new Date(now.getTime() - 1000 * 60 * 35).toISOString(),
        duration: 0,
        status: "no_answer",
        contactName: "Mike Williams",
        phoneNumber: "+1 (555) 456-7890",
        calendlyBooked: false,
      },
      {
        id: "5",
        timestamp: new Date(now.getTime() - 1000 * 60 * 45).toISOString(),
        duration: 320,
        status: "completed",
        contactName: "Emily Davis",
        phoneNumber: "+1 (555) 567-8901",
        calendlyBooked: true,
      },
      {
        id: "6",
        timestamp: new Date(now.getTime() - 1000 * 60 * 55).toISOString(),
        duration: 15,
        status: "busy",
        phoneNumber: "+1 (555) 678-9012",
        calendlyBooked: false,
      },
      {
        id: "7",
        timestamp: new Date(now.getTime() - 1000 * 60 * 65).toISOString(),
        duration: 210,
        status: "completed",
        contactName: "Robert Brown",
        phoneNumber: "+1 (555) 789-0123",
        calendlyBooked: false,
      },
      {
        id: "8",
        timestamp: new Date(now.getTime() - 1000 * 60 * 75).toISOString(),
        duration: 0,
        status: "failed",
        phoneNumber: "+1 (555) 890-1234",
        calendlyBooked: false,
      },
      {
        id: "9",
        timestamp: new Date(now.getTime() - 1000 * 60 * 85).toISOString(),
        duration: 55,
        status: "voicemail",
        contactName: "Lisa Anderson",
        phoneNumber: "+1 (555) 901-2345",
        calendlyBooked: false,
      },
      {
        id: "10",
        timestamp: new Date(now.getTime() - 1000 * 60 * 95).toISOString(),
        duration: 275,
        status: "completed",
        contactName: "David Wilson",
        phoneNumber: "+1 (555) 012-3456",
        calendlyBooked: true,
      },
    ],
  };
}

// ============================================================================
// MAIN PAGE COMPONENT
// ============================================================================

export default function Home() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);

  useEffect(() => {
    // Check authentication on mount
    const auth = localStorage.getItem(AUTH_KEY);
    setIsAuthenticated(auth === "authenticated");
  }, []);

  const handleLogin = () => {
    setIsAuthenticated(true);
  };

  // Show nothing while checking auth state
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 flex items-center justify-center">
        <SpinnerIcon className="w-8 h-8 text-indigo-600" />
      </div>
    );
  }

  // Show login if not authenticated
  if (!isAuthenticated) {
    return <LoginForm onLogin={handleLogin} />;
  }

  // Show dashboard if authenticated
  return <Dashboard />;
}
