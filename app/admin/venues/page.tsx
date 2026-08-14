"use client"

import Image from "next/image"
import { Star, MapPin, Plus } from "lucide-react"
import useSWR from "swr"
import { services } from "@/services"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"

export default function AdminVenuesPage() {
  const { data: venues } = useSWR("admin-venues", () => services.admin.venues())

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Partner venues surfaced in date recommendations. Sponsored venues appear first when they fit both members&apos;
          preferences.
        </p>
        <Button>
          <Plus className="size-4" />
          Add venue
        </Button>
      </div>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {venues?.map((v) => (
          <Card key={v.id} className="overflow-hidden">
            <div className="relative aspect-[16/10]">
              <Image
                src={v.imageUrl || "/images/venue-restaurant.png"}
                alt={v.name}
                fill
                className="object-cover"
                sizes="(max-width: 640px) 100vw, 33vw"
              />
              {v.sponsored ? (
                <div className="absolute right-3 top-3">
                  <Badge variant="gold">Sponsored</Badge>
                </div>
              ) : null}
            </div>
            <CardContent className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-serif text-lg font-medium text-foreground">{v.name}</h3>
                  <p className="flex items-center gap-1 text-sm text-muted-foreground">
                    <MapPin className="size-3.5" />
                    {v.suburb} · {v.category}
                  </p>
                </div>
                {v.rating ? (
                  <span className="flex items-center gap-1 text-sm font-medium text-foreground">
                    <Star className="size-3.5 fill-gold text-gold" />
                    {v.rating.toFixed(1)}
                  </span>
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-sm text-muted-foreground">{"R".repeat(v.priceLevel)}</span>
                {v.atmosphere.slice(0, 2).map((a) => (
                  <Badge key={a} variant="muted" className="capitalize">
                    {a.replace(/_/g, " ")}
                  </Badge>
                ))}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
