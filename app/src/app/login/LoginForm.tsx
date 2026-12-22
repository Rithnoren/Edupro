"use client";

import { useState } from "react";
import { ArrowRight, GraduationCap } from "lucide-react";
import { loginAction } from "./actions";

type SchoolOption = { id: string; name: string; logo: string; message: string; theme: "classic" | "purple" };

export default function LoginForm({
  schools,
  selected,
  error,
  next,
}: {
  schools: SchoolOption[];
  selected: string;
  error?: string;
  next?: string;
}) {
  const [schoolId, setSchoolId] = useState(selected);
  const school = schools.find((item) => item.id === schoolId);
  return (
    <div className={`grid min-h-screen lg:grid-cols-2 ${school?.theme === "purple" ? "theme-purple" : ""}`}>
      <section className="login-hero relative flex min-h-64 flex-col overflow-hidden bg-gradient-to-br from-lamaSky via-lamaSkyLight to-lamaPurple px-6 py-7 text-slate-900 sm:px-10 lg:min-h-screen lg:px-16 lg:py-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-36 -bottom-48 size-[32rem] rounded-full border-[4.5rem] border-white/30 sm:size-[42rem]"
        />
        <div className="relative z-10 flex items-center gap-3">
          {school?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={school.logo} alt="" className="max-h-14 max-w-28 object-contain" />
          ) : (
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-lamaYellow text-slate-800">
              <GraduationCap className="size-6" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="text-xl leading-tight font-bold break-words">{school?.name ?? "Schoolama"}</p>
            <p className="mt-1 text-[10px] font-bold tracking-[0.16em] text-slate-600 uppercase">School management</p>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-xl py-12 lg:py-20">
          <p className="text-xs font-bold tracking-[0.18em] text-slate-600 uppercase">One school community</p>
          <h2 className="mt-5 text-4xl leading-[1.08] font-bold tracking-tight sm:text-5xl xl:text-6xl">
            Every learner,
            <br />
            one community.
          </h2>
          <p className="mt-6 max-w-md text-base leading-relaxed text-slate-700 sm:text-lg">
            A connected space for learning, teaching and growing together.
          </p>
          <div className="mt-8 flex flex-wrap gap-2 text-[10px] font-bold tracking-wide text-slate-700 uppercase">
            {["Students", "Teachers", "Families"].map((item) => (
              <span key={item} className="rounded-md border border-white/70 bg-white/40 px-3 py-2">
                {item}
              </span>
            ))}
          </div>
        </div>
        <p className="relative z-10 hidden text-xs font-medium text-slate-600 lg:block">
          Supporting every step of the school journey.
        </p>
      </section>

      <section className="flex flex-col px-6 py-12 sm:px-10 lg:min-h-screen lg:px-16">
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-md">
            <p className="text-xs font-bold tracking-[0.18em] text-slate-500 uppercase">Welcome to Schoolama</p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">Sign in to your account</h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-500">
              Enter your school account details to continue.
            </p>

            <form action={loginAction} className="mt-8 flex flex-col gap-5">
              {error && (
                <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-700">
                  {error}
                </p>
              )}
              <input type="hidden" name="next" value={next ?? ""} />
              {schools.length > 0 && (
                <label className="flex flex-col gap-2 text-sm font-semibold text-slate-700">
                  School
                  <select
                    name="schoolId"
                    required
                    value={schoolId}
                    onChange={(event) => setSchoolId(event.target.value)}
                    className="input min-h-12 font-normal"
                  >
                    <option value="">Select a school</option>
                    {schools.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {school?.message && (
                <p className="rounded-md bg-lamaSkyLight p-3 text-sm whitespace-pre-wrap text-slate-700">
                  {school.message}
                </p>
              )}
              <label className="flex flex-col gap-2 text-sm font-semibold text-slate-700">
                Email
                <input
                  name="email"
                  type="email"
                  required
                  autoComplete="username"
                  className="input min-h-12 font-normal"
                />
              </label>
              <label className="flex flex-col gap-2 text-sm font-semibold text-slate-700">
                Password
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  className="input min-h-12 font-normal"
                />
              </label>
              <label className="flex items-start gap-2 text-sm text-slate-600">
                <input name="rememberMe" type="checkbox" className="mt-0.5" />
                <span>Keep me signed in on this device for 30 days</span>
              </label>
              <button className="btn-primary mt-1 flex min-h-12 items-center justify-center gap-3 font-semibold shadow-sm">
                Sign in <ArrowRight className="size-4" aria-hidden="true" />
              </button>
            </form>
            <p className="mt-7 text-center text-xs leading-relaxed text-slate-500">
              Need access? Contact your school administrator.
            </p>
          </div>
        </div>
        <p className="mt-12 text-center text-xs text-slate-400">Made for your school community.</p>
      </section>
    </div>
  );
}
