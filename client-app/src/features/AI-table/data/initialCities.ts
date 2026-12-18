import type { TouristDestination } from "../components/Board";
import { dailyWorkingHours } from "./workingHoursFixtures";

const louvreHours = dailyWorkingHours({ opens: "09:00", closes: "18:00" });

export const initialCities: TouristDestination[] = [
  {
    name: "Paris",
    columns: [
      {
        id: "paris_top",
        title: "Top Attractions",
        tasks: [
          {
            id: 1,
            mustVisit: true,
            stable: true,
            isTraditional: true,
            isCountrywide: false,
            name: "Eiffel Tower",
            address: "Champ de Mars, 5 Av. Anatole France, 75007 Paris",
            category: "POINT_OF_INTEREST_AND_LANDMARK",
            infoFrom: "Official site + guides",
            note: "Book summit tickets in advance; best at sunset",
            visitDuration: { minMinutes: 90, maxMinutes: 120 }
          },
          {
            id: 2,
            mustVisit: true,
            stable: true,
            isTraditional: true,
            isCountrywide: false,
            name: "Louvre Museum",
            address: "Rue de Rivoli, 75001 Paris",
            category: "ART_MUSEUM",
            infoFrom: "Official site; audio guide",
            note: "Closed Tue; arrive early; focus on Denon wing",
            workingHours: {
              ...louvreHours,
              week: {
                ...louvreHours.week,
                TUESDAY: { state: "CLOSED" },
                FRIDAY: { periods: [{ opens: "09:00", closes: "21:00" }] }
              }
            },
            visitDuration: { minMinutes: 180, maxMinutes: 240 }
          },
          {
            id: 3,
            mustVisit: true,
            stable: false,
            isTraditional: true,
            isCountrywide: false,
            name: "Cathédrale Notre-Dame de Paris",
            address: "6 Parvis Notre-Dame, 75004 Paris",
            category: "RELIGIOUS_SITE",
            infoFrom: "City updates",
            note: "Restoration ongoing; view from Pont au Double\n\nExterior accessible; interior reopening timeline",
            visitDuration: { minMinutes: 30, maxMinutes: 45 }
          }
        ]
      },
      {
        id: "paris_secondary",
        title: "Secondary Spots",
        tasks: [
          {
            id: 4,
            mustVisit: false,
            stable: true,
            isTraditional: true,
            isCountrywide: false,
            name: "Montmartre & Sacré-Cœur",
            address: "35 Rue du Chevalier de la Barre, 75018 Paris",
            category: "RELIGIOUS_SITE",
            infoFrom: "Walking guides",
            note: "View at dusk; avoid tourist traps on Place du Tertre",
            visitDuration: { minMinutes: 90, maxMinutes: 120 }
          },
          {
            id: 5,
            mustVisit: false,
            stable: true,
            isTraditional: false,
            isCountrywide: false,
            name: "Musée d’Orsay",
            address: "1 Rue de la Légion d’Honneur, 75007 Paris",
            category: "ART_MUSEUM",
            infoFrom: "Official site",
            note: "Impressionists highlight; Mon closed",
            visitDuration: { minMinutes: 120, maxMinutes: 180 }
          },
          {
            id: 6,
            mustVisit: false,
            stable: true,
            isTraditional: false,
            isCountrywide: true,
            name: "Seine River Cruise",
            address: "Quai de la Bourdonnais, 75007 Paris",
            category: "WATER_BASED_ACTIVITY",
            infoFrom: "Operators websites",
            note: "Night cruise for lights; sit starboard for Eiffel views\n\nFrequent departures; evening best",
            optimalVisitPeriod: "01 Jan - 30 Mar",
            visitDuration: { minMinutes: 60, maxMinutes: 60 }
          }
        ]
      },
      {
        id: "paris_excluded",
        title: "Excluded Attractions",
        tasks: [
          {
            id: 7,
            mustVisit: false,
            stable: true,
            isTraditional: false,
            isCountrywide: false,
            name: "La Défense Grande Arche",
            address: "1 Parvis de La Défense, 92800 Puteaux",
            category: "OTHER_LANDMARK",
            infoFrom: "Blogs",
            note: "Skip due to time; far from core sights",
          },
          {
            id: 8,
            mustVisit: false,
            stable: true,
            isTraditional: false,
            isCountrywide: false,
            name: "Galeries Lafayette Rooftop (alternative view)",
            address: "25 Rue de la Chaussée d’Antin, 75009 Paris",
            category: "VIEWPOINT",
            infoFrom: "Store site",
            note: "",
            visitDuration: { minMinutes: 20, maxMinutes: 20 }
          }
        ]
      }
    ]
  },
  {
    name: "London",
    columns: [
      {
        id: "london_top",
        title: "Top Attractions",
        tasks: [
          {
            id: 9,
            mustVisit: true,
            stable: true,
            isTraditional: true,
            isCountrywide: false,
            name: "Tower of London",
            address: "Tower Hill, London EC3N 4AB",
            category: "HISTORIC_SITE",
            infoFrom: "Official site",
            note: "Book tickets; join Yeoman Warder tour",
            visitDuration: { minMinutes: 120, maxMinutes: 180 }
          }
        ]
      },
      {
        id: "london_secondary",
        title: "Secondary Spots",
        tasks: [
          {
            id: 10,
            mustVisit: false,
            stable: true,
            isTraditional: false,
            isCountrywide: false,
            name: "Borough Market",
            address: "8 Southwark St, London SE1 1TL",
            category: "FOOD",
            infoFrom: "Market site",
            note: "Best weekday mornings",
            visitDuration: { minMinutes: 60, maxMinutes: 90 }
          }
        ]
      },
      {
        id: "london_excluded",
        title: "Excluded Attractions",
        tasks: [
          {
            id: 11,
            mustVisit: false,
            stable: true,
            isTraditional: true,
            isCountrywide: false,
            name: "Madame Tussauds",
            address: "Marylebone Rd, London NW1 5LR",
            category: "SPECIALITY_MUSEUM",
            infoFrom: "Guides",
            note: "Skipping due to time",
          }
        ]
      }
    ]
  }
];
