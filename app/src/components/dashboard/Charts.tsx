"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart,
  RadialBar, RadialBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

export function GenderChart({ boys, girls }: { boys: number; girls: number }) {
  const data = [
    { name: "Boys", value: boys, fill: "var(--chart-primary, #C3EBFA)" },
    { name: "Girls", value: girls, fill: "var(--chart-secondary, #FAE27C)" },
  ];
  return (
    <div className="h-48 w-full">
      <ResponsiveContainer>
        <RadialBarChart cx="50%" cy="50%" innerRadius="40%" outerRadius="100%" barSize={30} data={data}>
          <RadialBar background dataKey="value" />
          <Tooltip />
        </RadialBarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function AttendanceChart({ data }: { data: { name: string; present: number; absent: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <BarChart data={data} barSize={20}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ddd" />
          <XAxis dataKey="name" axisLine={false} tick={{ fill: "#6b7280" }} tickLine={false} />
          <YAxis axisLine={false} tick={{ fill: "#6b7280" }} tickLine={false} allowDecimals={false} />
          <Tooltip />
          <Legend align="left" verticalAlign="top" wrapperStyle={{ paddingTop: 8, paddingBottom: 24 }} />
          <Bar dataKey="present" fill="var(--chart-secondary, #FAE27C)" radius={[10, 10, 0, 0]} />
          <Bar dataKey="absent" fill="var(--chart-primary, #C3EBFA)" radius={[10, 10, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FinanceChart({ data }: { data: { name: string; income: number; expense: number }[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="#ddd" />
          <XAxis dataKey="name" axisLine={false} tick={{ fill: "#6b7280" }} tickLine={false} />
          <YAxis axisLine={false} tick={{ fill: "#6b7280" }} tickLine={false} />
          <Tooltip />
          <Legend align="center" verticalAlign="top" wrapperStyle={{ paddingTop: 10, paddingBottom: 30 }} />
          <Line type="monotone" dataKey="income" stroke="var(--chart-primary, #C3EBFA)" strokeWidth={5} />
          <Line type="monotone" dataKey="expense" stroke="var(--chart-tertiary, #CFCEFF)" strokeWidth={5} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PerformanceGauge({ value, label }: { value: number; label: string }) {
  const data = [
    { name: "score", value, fill: "var(--chart-tertiary, #CFCEFF)" },
    { name: "rest", value: Math.max(0, 100 - value), fill: "#E5E7EB" },
  ];
  return (
    <div className="relative h-40 w-full">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={data} dataKey="value" startAngle={180} endAngle={0} innerRadius="70%" outerRadius="100%" cy="100%" stroke="none">
            {data.map((d) => <Cell key={d.name} fill={d.fill} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="text-2xl font-bold">{label}</div>
        <div className="text-xs text-gray-400">{Math.round(value)}%</div>
      </div>
    </div>
  );
}
