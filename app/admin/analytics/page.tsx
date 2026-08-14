"use client"

import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { useAdminAnalytics } from "@/lib/hooks"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart"

const growthConfig = {
  members: { label: "Total members", color: "var(--chart-1)" },
  verified: { label: "Verified", color: "var(--chart-2)" },
} satisfies ChartConfig

const funnelConfig = {
  value: { label: "Members", color: "var(--chart-1)" },
} satisfies ChartConfig

const outcomesConfig = {
  introductions: { label: "Introductions", color: "var(--chart-1)" },
  dates: { label: "Dates arranged", color: "var(--chart-2)" },
} satisfies ChartConfig

export default function AdminAnalyticsPage() {
  const { data } = useAdminAnalytics()

  if (!data) return null

  const { growth, funnel, outcomes } = data

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Membership growth</CardTitle>
            <CardDescription>Total vs. fully verified members</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={growthConfig} className="aspect-[16/10] w-full">
              <AreaChart data={growth} margin={{ left: 4, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
                <YAxis tickLine={false} axisLine={false} width={36} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <defs>
                  <linearGradient id="fillMembers" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-members)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--color-members)" stopOpacity={0.03} />
                  </linearGradient>
                  <linearGradient id="fillVerified" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-verified)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--color-verified)" stopOpacity={0.03} />
                  </linearGradient>
                </defs>
                <Area
                  dataKey="members"
                  type="monotone"
                  stroke="var(--color-members)"
                  fill="url(#fillMembers)"
                  strokeWidth={2}
                />
                <Area
                  dataKey="verified"
                  type="monotone"
                  stroke="var(--color-verified)"
                  fill="url(#fillVerified)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Member funnel</CardTitle>
            <CardDescription>From application to meeting in person</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={funnelConfig} className="aspect-[16/10] w-full">
              <BarChart data={funnel} layout="vertical" margin={{ left: 24, right: 12 }}>
                <CartesianGrid horizontal={false} />
                <XAxis type="number" hide />
                <YAxis dataKey="stage" type="category" tickLine={false} axisLine={false} width={100} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="value" fill="var(--color-value)" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Introductions &amp; dates arranged</CardTitle>
          <CardDescription>Monthly matching activity across the community</CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer config={outcomesConfig} className="aspect-[24/9] w-full">
            <BarChart data={outcomes} margin={{ left: 4, right: 8, top: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
              <YAxis tickLine={false} axisLine={false} width={36} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="introductions" fill="var(--color-introductions)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="dates" fill="var(--color-dates)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>
    </div>
  )
}
