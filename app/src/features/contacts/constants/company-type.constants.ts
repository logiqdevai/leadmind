/**
 * Preset company types offered in the contact form and filters. The API stores free text, so
 * a contact can carry a value that is not in this list (e.g. from an import or the public API).
 */
export const COMPANY_TYPES = [
    // Accommodation
    "Hotel",
    "Boutique hotel",
    "Resort",
    "Hostel",
    "Guest house",
    "Bed & breakfast",
    "Villa",
    "Apartment rental",
    "Vacation rental",
    "Campground",
    "Glamping",
    "Property management",
    // Food & drink
    "Restaurant",
    "Cafe",
    "Bar",
    "Pub",
    "Nightclub",
    "Beach bar",
    "Bakery",
    "Pastry shop",
    "Fast food",
    "Pizzeria",
    "Taverna",
    "Catering",
    "Food truck",
    "Winery",
    "Brewery",
    "Distillery",
    // Travel & leisure
    "Travel agency",
    "Tour operator",
    "Car rental",
    "Boat rental",
    "Yacht charter",
    "Taxi / transfer service",
    "Activity provider",
    "Diving center",
    "Water sports",
    "Museum",
    "Event venue",
    "Wedding venue",
    "Event planner",
    "Cinema",
    // Health & wellness
    "Clinic",
    "Dental clinic",
    "Pharmacy",
    "Veterinary clinic",
    "Physiotherapy",
    "Medical center",
    "Spa",
    "Gym",
    "Yoga studio",
    "Salon",
    "Barbershop",
    "Beauty center",
    "Tattoo studio",
    // Retail
    "Retail shop",
    "Clothing store",
    "Jewelry store",
    "Souvenir shop",
    "Supermarket",
    "Mini market",
    "Butcher",
    "Florist",
    "Bookstore",
    "Electronics store",
    "Furniture store",
    "Pet shop",
    "Optician",
    // Services
    "Agency",
    "Marketing agency",
    "Real estate agency",
    "Law firm",
    "Accounting firm",
    "Consulting",
    "Insurance agency",
    "Bank",
    "Architecture firm",
    "Construction company",
    "Cleaning company",
    "Laundry",
    "Photography studio",
    "Printing shop",
    "Auto repair",
    "Car dealership",
    "Gas station",
    // Education & other
    "School",
    "Language school",
    "Kindergarten",
    "University",
    "Nonprofit",
    "Government office",
    "Software company",
    "Manufacturer",
    "Wholesaler",
    "Farm",
    "Logistics",
    "Other",
] as const;

export const COMPANY_TYPE_OPTIONS = COMPANY_TYPES.map((label) => ({ id: label, label }));

/** Preset options, plus the contact's current value when it is a custom one not in the list. */
export function companyTypeOptions(current?: string | null) {
    const value = current?.trim();
    if (value && !(COMPANY_TYPES as readonly string[]).includes(value)) {
        return [{ id: value, label: value }, ...COMPANY_TYPE_OPTIONS];
    }
    return COMPANY_TYPE_OPTIONS;
}
