"""Country/continent/demonym reference data used by normalization, matching and NL search."""

_CONTINENT_COUNTRIES: dict[str, list[str]] = {
    "Africa": [
        "Algeria", "Angola", "Benin", "Botswana", "Burkina Faso", "Burundi", "Cabo Verde", "Cameroon",
        "Central African Republic", "Chad", "Comoros", "Congo", "Democratic Republic of the Congo",
        "Cote d'Ivoire", "Djibouti", "Egypt", "Equatorial Guinea", "Eritrea", "Eswatini", "Ethiopia",
        "Gabon", "Gambia", "Ghana", "Guinea", "Guinea-Bissau", "Kenya", "Lesotho", "Liberia", "Libya",
        "Madagascar", "Malawi", "Mali", "Mauritania", "Mauritius", "Morocco", "Mozambique", "Namibia",
        "Niger", "Nigeria", "Rwanda", "Sao Tome and Principe", "Senegal", "Seychelles", "Sierra Leone",
        "Somalia", "South Africa", "South Sudan", "Sudan", "Tanzania", "Togo", "Tunisia", "Uganda",
        "Zambia", "Zimbabwe",
    ],
    "Asia": [
        "Afghanistan", "Bangladesh", "Bhutan", "Brunei", "Cambodia", "China", "Hong Kong", "India",
        "Indonesia", "Iran", "Iraq", "Israel", "Japan", "Jordan", "Kazakhstan", "Kuwait", "Kyrgyzstan",
        "Laos", "Lebanon", "Malaysia", "Maldives", "Mongolia", "Myanmar", "Nepal", "North Korea", "Oman",
        "Pakistan", "Palestine", "Philippines", "Qatar", "Saudi Arabia", "Singapore", "South Korea",
        "Sri Lanka", "Syria", "Taiwan", "Tajikistan", "Thailand", "Timor-Leste", "Turkey",
        "Turkmenistan", "United Arab Emirates", "Uzbekistan", "Vietnam", "Yemen",
    ],
    "Europe": [
        "Albania", "Austria", "Belarus", "Belgium", "Bosnia and Herzegovina", "Bulgaria", "Croatia",
        "Cyprus", "Czech Republic", "Denmark", "Estonia", "Finland", "France", "Germany", "Greece",
        "Hungary", "Iceland", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Moldova",
        "Montenegro", "Netherlands", "North Macedonia", "Norway", "Poland", "Portugal", "Romania",
        "Russia", "Serbia", "Slovakia", "Slovenia", "Spain", "Sweden", "Switzerland", "Ukraine",
        "United Kingdom",
    ],
    "North America": [
        "Canada", "United States", "Mexico", "Guatemala", "Honduras", "El Salvador", "Nicaragua",
        "Costa Rica", "Panama", "Cuba", "Jamaica", "Haiti", "Dominican Republic", "Trinidad and Tobago",
        "Bahamas", "Barbados",
    ],
    "South America": [
        "Argentina", "Bolivia", "Brazil", "Chile", "Colombia", "Ecuador", "Guyana", "Paraguay", "Peru",
        "Suriname", "Uruguay", "Venezuela",
    ],
    "Oceania": ["Australia", "New Zealand", "Fiji", "Papua New Guinea", "Samoa", "Tonga", "Vanuatu"],
}

COUNTRY_TO_CONTINENT: dict[str, str] = {
    c.lower(): cont for cont, countries in _CONTINENT_COUNTRIES.items() for c in countries
}
ALL_COUNTRIES: list[str] = [c for countries in _CONTINENT_COUNTRIES.values() for c in countries]

_ALIASES = {
    "usa": "United States", "us": "United States", "u.s.": "United States", "united states of america": "United States",
    "america": "United States", "uk": "United Kingdom", "u.k.": "United Kingdom", "great britain": "United Kingdom",
    "england": "United Kingdom", "uae": "United Arab Emirates", "drc": "Democratic Republic of the Congo",
    "dr congo": "Democratic Republic of the Congo", "ivory coast": "Cote d'Ivoire", "côte d'ivoire": "Cote d'Ivoire",
    "korea": "South Korea", "republic of korea": "South Korea", "holland": "Netherlands", "swaziland": "Eswatini",
    "cape verde": "Cabo Verde", "czechia": "Czech Republic", "türkiye": "Turkey", "turkiye": "Turkey",
}

DEMONYMS = {
    "nigerian": "Nigeria", "ghanaian": "Ghana", "kenyan": "Kenya", "south african": "South Africa",
    "egyptian": "Egypt", "rwandan": "Rwanda", "ugandan": "Uganda", "tanzanian": "Tanzania",
    "ethiopian": "Ethiopia", "cameroonian": "Cameroon", "senegalese": "Senegal", "moroccan": "Morocco",
    "american": "United States", "british": "United Kingdom", "canadian": "Canada", "indian": "India",
    "pakistani": "Pakistan", "german": "Germany", "french": "France", "brazilian": "Brazil",
    "chinese": "China", "japanese": "Japan", "australian": "Australia", "zambian": "Zambia",
    "zimbabwean": "Zimbabwe", "malawian": "Malawi", "tunisian": "Tunisia", "algerian": "Algeria",
}
CONTINENT_DEMONYMS = {
    "african": "Africa", "asian": "Asia", "european": "Europe", "latin american": "South America",
}


def normalize_country(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip().rstrip(".").lower()
    if v in _ALIASES:
        return _ALIASES[v]
    if v in COUNTRY_TO_CONTINENT:
        return next(c for c in ALL_COUNTRIES if c.lower() == v)
    if v in DEMONYMS:
        return DEMONYMS[v]
    return value.strip()


def continent_of(country: str | None) -> str | None:
    c = normalize_country(country)
    return COUNTRY_TO_CONTINENT.get(c.lower()) if c else None


def normalize_continent(value: str | None) -> str | None:
    if not value:
        return None
    v = value.strip().lower()
    for cont in list(_CONTINENT_COUNTRIES) + ["Global", "Antarctica"]:
        if v == cont.lower():
            return cont
    if v in ("worldwide", "international", "global", "world"):
        return "Global"
    if v in CONTINENT_DEMONYMS:
        return CONTINENT_DEMONYMS[v]
    if v in ("latin america", "latam"):
        return "South America"
    return None
