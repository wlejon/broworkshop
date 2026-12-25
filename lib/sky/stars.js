// lib/sky/stars.js: the bright stars, the figures people draw between them, and the Milky Way.
//
// All of it is FROM MEMORY: places for 2000 to a minute of arc or two, brightness to a tenth, colour (B-V) where it was
// remembered. Good for a chart and for finding one's way; not a catalogue. Variable stars have a usual brightness.

import { FAINT_TEXT } from './faint.js';
import { DEG, wrap } from './time.js';
import { fromAngles, fromGalactic, toAngles } from './coords.js';

// Code, name, genitive; stars as letter, right ascension (h m), declination (° ′), magnitude, B-V, name; the figure's lines.
const SKY = `
And|Andromeda|Andromedae|α 0 8.4 +29 05 2.06 -0.11 Alpheratz, β 1 9.7 +35 37 2.05 1.58 Mirach, γ 2 3.9 +42 20 2.10 1.37 Almach, δ 0 39.3 +30 52 3.27 1.28, μ 0 56.8 +38 30 3.87 0.13, ν 0 49.8 +41 05 4.53 -0.15, π 0 36.9 +33 43 4.36 -0.14, ο 23 1.9 +42 20 3.62 -0.09|α-δ-β-γ δ-π β-μ-ν
Ant|Antlia|Antliae|α 10 27.2 -31 04 4.25 1.45|
Aps|Apus|Apodis|α 14 47.9 -79 03 3.83 1.43, γ 16 33.5 -78 54 3.86 0.91|α-γ
Aql|Aquila|Aquilae|α 19 50.8 +8 52 0.77 0.22 Altair, β 19 55.3 +6 24 3.71 0.86 Alshain, γ 19 46.3 +10 37 2.72 1.52 Tarazed, δ 19 25.5 +3 07 3.36 0.32, ζ 19 5.4 +13 52 2.99 0.01, η 19 52.5 +1 00 3.90 0.7, θ 20 11.3 -0 49 3.23 -0.07, λ 19 6.2 -4 53 3.44 -0.09|ζ-γ-α-β-θ-η-δ-λ δ-ζ
Aqr|Aquarius|Aquarii|α 22 5.8 -0 19 2.96 0.98 Sadalmelik, β 21 31.6 -5 34 2.91 0.83 Sadalsuud, γ 22 21.7 -1 23 3.84 -0.05, δ 22 54.6 -15 49 3.27 0.05 Skat, ε 20 47.7 -9 30 3.77 0.01, ζ 22 28.8 -0 01 3.65 0.4, η 22 35.4 -0 07 4.02 -0.09, θ 22 16.8 -7 47 4.16 0.98, λ 22 52.6 -7 35 3.74 1.64, 88 23 9.4 -21 10 3.66 1.22|ε-β-α-γ-ζ-η-λ-δ-88 α-θ-λ
Ara|Ara|Arae|α 17 31.8 -49 53 2.95 -0.17, β 17 25.3 -55 32 2.85 1.46, γ 17 25.4 -56 23 3.34 -0.13, δ 17 31.1 -60 41 3.62 -0.1, ε 16 59.6 -53 10 4.06 1.45, ζ 16 58.6 -55 59 3.13 1.6|α-β-γ-δ γ-ζ-ε-α
Ari|Aries|Arietis|α 2 7.2 +23 28 2.00 1.15 Hamal, β 1 54.6 +20 48 2.64 0.13 Sheratan, γ 1 53.5 +19 18 3.88 -0.04 Mesarthim, 41 2 50.0 +27 16 3.63 -0.1|41-α-β-γ
Aur|Auriga|Aurigae|α 5 16.7 +46 00 0.08 0.8 Capella, β 5 59.5 +44 57 1.90 0.03 Menkalinan, δ 5 59.5 +54 17 3.72 1.0, ε 5 2.0 +43 49 2.99 0.54, ζ 5 2.5 +41 05 3.75 1.22, η 5 6.5 +41 14 3.17 -0.18, θ 5 59.7 +37 13 2.62 -0.08, ι 4 57.0 +33 10 2.69 1.53 Hassaleh|α-β-θ-βTau-ι-η-ε-α η-ζ α-δ-β
Boo|Boötes|Boötis|α 14 15.7 +19 11 -0.04 1.23 Arcturus, β 15 1.9 +40 23 3.50 0.97 Nekkar, γ 14 32.1 +38 18 3.03 0.19 Seginus, δ 15 15.5 +33 19 3.47 0.95, ε 14 45.0 +27 04 2.37 0.97 Izar, ζ 14 41.1 +13 44 3.78 0.05, η 13 54.7 +18 24 2.68 0.58 Muphrid, ρ 14 31.8 +30 22 3.58 1.3|α-ε-δ-β-γ-ρ-α-η α-ζ
CMa|Canis Major|Canis Majoris|α 6 45.1 -16 43 -1.46 0.0 Sirius, β 6 22.7 -17 57 1.98 -0.23 Mirzam, δ 7 8.4 -26 24 1.84 0.68 Wezen, ε 6 58.6 -28 58 1.50 -0.21 Adhara, ζ 6 20.3 -30 04 3.02 -0.19, η 7 24.1 -29 18 2.45 -0.08 Aludra, ο 7 3.0 -23 50 3.02 -0.08, σ 7 1.7 -27 56 3.47 1.73|β-α-ο-δ-η δ-σ-ε-ζ
CMi|Canis Minor|Canis Minoris|α 7 39.3 +5 14 0.38 0.42 Procyon, β 7 27.2 +8 17 2.90 -0.09 Gomeisa|α-β
CVn|Canes Venatici|Canum Venaticorum|α 12 56.0 +38 19 2.81 -0.12 Cor Caroli, β 12 33.7 +41 21 4.26 0.59 Chara|α-β
Cam|Camelopardalis|Camelopardalis|α 4 54.1 +66 21 4.29 0.03, β 5 3.4 +60 27 4.03 0.92|α-β
Cap|Capricornus|Capricorni|α 20 18.1 -12 33 3.57 0.94 Algedi, β 20 21.0 -14 47 3.08 0.79 Dabih, γ 21 40.1 -16 40 3.68 0.32, δ 21 47.0 -16 08 2.87 0.29 Deneb Algedi, ζ 21 26.7 -22 25 3.74 1.0, θ 21 5.9 -17 14 4.07 -0.01, ι 21 22.2 -16 50 4.28 0.9, ψ 20 46.1 -25 16 4.14 0.43, ω 20 51.8 -26 55 4.11 1.64|α-β-ψ-ω-ζ-δ-γ-ι-θ-β
Car|Carina|Carinae|α 6 24.0 -52 42 -0.72 0.15 Canopus, β 9 13.2 -69 43 1.68 0.0 Miaplacidus, ε 8 22.5 -59 31 1.86 1.28 Avior, θ 10 43.0 -64 24 2.76 -0.22, ι 9 17.1 -59 17 2.25 0.18 Aspidiske, υ 9 47.1 -65 04 2.97 0.27, χ 7 56.8 -52 59 3.47 -0.18, ω 10 13.7 -70 02 3.32 -0.08|α-χ-ε-ι-υ-θ-ω-β-υ
Cas|Cassiopeia|Cassiopeiae|α 0 40.5 +56 32 2.23 1.17 Schedar, β 0 9.2 +59 09 2.27 0.34 Caph, γ 0 56.7 +60 43 2.47 -0.15, δ 1 25.8 +60 14 2.68 0.13 Ruchbah, ε 1 54.4 +63 40 3.38 -0.15 Segin, η 0 49.1 +57 49 3.44 0.57|β-α-γ-δ-ε
Cen|Centaurus|Centauri|α 14 39.6 -60 50 -0.27 0.71 Rigil Kentaurus, β 14 3.8 -60 22 0.61 -0.23 Hadar, γ 12 41.5 -48 58 2.17 -0.01, δ 12 8.4 -50 43 2.60 -0.12, ε 13 39.9 -53 28 2.30 -0.22, ζ 13 55.5 -47 17 2.55 -0.22, η 14 35.5 -42 09 2.31 -0.19, θ 14 6.7 -36 22 2.06 1.01 Menkent, ι 13 20.6 -36 43 2.75 0.04, κ 14 59.2 -42 06 3.13 -0.2, λ 11 35.8 -63 01 3.13 -0.04, μ 13 49.6 -42 28 3.04 -0.17, ν 13 49.5 -41 41 3.41 -0.22|α-ε β-ε-ζ-μ-ν-θ ν-ι ζ-η-κ ε-γ-δ-λ
Cep|Cepheus|Cephei|α 21 18.6 +62 35 2.44 0.22 Alderamin, β 21 28.7 +70 34 3.23 -0.22 Alfirk, γ 23 39.3 +77 38 3.21 1.03 Errai, δ 22 29.2 +58 25 3.95 0.6, ζ 22 10.9 +58 12 3.35 1.57, η 20 45.3 +61 50 3.43 0.92, ι 22 49.7 +66 12 3.52 1.05, μ 21 43.5 +58 47 4.08 2.35|η-α-β-γ-ι-δ-ζ-μ-α β-ι
Cet|Cetus|Ceti|α 3 2.3 +4 05 2.53 1.64 Menkar, β 0 43.6 -17 59 2.04 1.02 Diphda, γ 2 43.3 +3 14 3.47 0.09, δ 2 39.5 +0 20 4.07 -0.22, ζ 1 51.5 -10 20 3.73 1.14, η 1 8.6 -10 11 3.45 1.16, θ 1 24.0 -8 11 3.60 1.06, ι 0 19.4 -8 49 3.56 1.22, ο 2 19.3 -2 59 6.00 1.42 Mira, τ 1 44.1 -15 56 3.50 0.72|α-γ-δ-ο-ζ-θ-η-ι-β-τ-ζ
Cha|Chamaeleon|Chamaeleontis|α 8 18.5 -76 55 4.07 0.4, γ 10 35.5 -78 36 4.11 1.58|α-γ
Cir|Circinus|Circini|α 14 42.5 -64 59 3.19 0.24, β 15 17.5 -58 48 4.07 0.09|α-β
Cnc|Cancer|Cancri|α 8 58.5 +11 51 4.25 0.14 Acubens, β 8 16.5 +9 11 3.52 1.48, γ 8 43.3 +21 28 4.66 0.02, δ 8 44.7 +18 09 3.94 1.08, ι 8 46.7 +28 46 4.02 1.01|ι-γ-δ-α δ-β
Col|Columba|Columbae|α 5 39.6 -34 04 2.64 -0.12 Phact, β 5 51.0 -35 46 3.12 1.16, ε 5 31.2 -35 28 3.87 1.14, η 5 59.1 -42 49 3.96 1.14|ε-α-β-η
Com|Coma Berenices|Comae Berenices|α 13 10.0 +17 32 4.32 0.45, β 13 11.9 +27 53 4.26 0.57, γ 12 26.9 +28 16 4.36 1.13|α-β-γ
CrA|Corona Australis|Coronae Australis|α 19 9.5 -37 54 4.11 0.04, β 19 10.0 -39 20 4.11 1.2, γ 19 6.4 -37 04 4.23 0.52|γ-α-β
CrB|Corona Borealis|Coronae Borealis|α 15 34.7 +26 43 2.23 -0.02 Alphecca, β 15 27.8 +29 06 3.68 0.28, γ 15 42.7 +26 18 3.84 0.0, δ 15 49.6 +26 04 4.63 0.8, ε 15 57.6 +26 53 4.15 1.23, θ 15 32.9 +31 22 4.14 -0.13|θ-β-α-γ-δ-ε
Crt|Crater|Crateris|α 10 59.8 -18 18 4.08 1.09, β 11 11.7 -22 50 4.48 0.03, γ 11 24.9 -17 41 4.08 0.21, δ 11 19.3 -14 47 3.56 1.12|α-δ-γ-β-α
Cru|Crux|Crucis|α 12 26.6 -63 06 0.77 -0.24 Acrux, β 12 47.7 -59 41 1.25 -0.23 Mimosa, γ 12 31.2 -57 07 1.63 1.59 Gacrux, δ 12 15.1 -58 45 2.80 -0.23 Imai|α-γ β-δ
Crv|Corvus|Corvi|α 12 8.4 -24 44 4.02 0.32, β 12 34.4 -23 24 2.65 0.89 Kraz, γ 12 15.8 -17 33 2.59 -0.11 Gienah, δ 12 29.9 -16 31 2.95 -0.05 Algorab, ε 12 10.1 -22 37 3.00 1.33|α-ε-γ-δ-β-ε
Cyg|Cygnus|Cygni|α 20 41.4 +45 17 1.25 0.09 Deneb, β 19 30.7 +27 58 3.08 1.13 Albireo, γ 20 22.2 +40 15 2.20 0.68 Sadr, δ 19 45.0 +45 08 2.87 -0.03, ε 20 46.2 +33 58 2.46 1.03 Aljanah, ζ 21 12.9 +30 14 3.20 0.99, η 19 56.3 +35 05 3.89 1.02, ι 19 29.7 +51 44 3.79 0.14, κ 19 17.1 +53 22 3.77 0.96|α-γ-η-β ζ-ε-γ-δ-ι-κ
Del|Delphinus|Delphini|α 20 39.6 +15 55 3.77 -0.06 Sualocin, β 20 37.5 +14 36 3.63 0.44 Rotanev, γ 20 46.7 +16 07 3.87 1.04, δ 20 43.5 +15 04 4.43 0.32, ε 20 33.2 +11 18 4.03 -0.13|ε-β-α-γ-δ-β
Dor|Dorado|Doradus|α 4 34.0 -55 03 3.27 -0.1, β 5 33.6 -62 29 3.76 0.8, γ 4 16.0 -51 29 4.25 0.3|γ-α-β
Dra|Draco|Draconis|α 14 4.4 +64 23 3.65 -0.05 Thuban, β 17 30.4 +52 18 2.79 0.98 Rastaban, γ 17 56.6 +51 29 2.23 1.52 Eltanin, δ 19 12.6 +67 40 3.07 1.0 Altais, ε 19 48.2 +70 16 3.83 0.89, ζ 17 8.8 +65 43 3.17 -0.12, η 16 24.0 +61 31 2.74 0.91 Athebyne, θ 16 1.9 +58 34 4.01 0.52, ι 15 24.9 +58 58 3.29 1.16 Edasich, κ 12 33.5 +69 47 3.87 -0.13, λ 11 31.4 +69 20 3.84 1.62 Giausar, ν 17 32.2 +55 11 4.13 0.27, ξ 17 53.5 +56 52 3.75 1.18, χ 18 21.1 +72 44 3.57 0.49|λ-κ-α-ι-θ-η-ζ-χ-ε-δ-ξ-γ-β-ν-ξ
Equ|Equuleus|Equulei|α 21 15.8 +5 15 3.92 0.53|
Eri|Eridanus|Eridani|α 1 37.7 -57 14 0.46 -0.16 Achernar, β 5 7.8 -5 05 2.79 0.13 Cursa, γ 3 58.0 -13 31 2.95 1.59 Zaurak, δ 3 43.2 -9 46 3.54 0.92, ε 3 32.9 -9 27 3.73 0.88, η 2 56.4 -8 54 3.89 1.11, θ 2 58.3 -40 18 2.91 0.14 Acamar, ν 4 36.3 -3 21 3.93 -0.21, ο 4 11.9 -6 50 4.04 0.33, τ 3 19.5 -21 45 3.69 1.62, υ 4 35.6 -30 34 3.82 0.98, φ 2 16.5 -51 31 3.56 -0.12, χ 1 56.0 -51 37 3.70 0.85|β-ν-ο-γ-δ-ε-η-τ-υ-θ-φ-χ-α
For|Fornax|Fornacis|α 3 12.1 -28 59 3.87 0.52, β 2 49.1 -32 24 4.46 0.99|α-β
Gem|Gemini|Geminorum|α 7 34.6 +31 53 1.58 0.03 Castor, β 7 45.3 +28 02 1.14 1.0 Pollux, γ 6 37.7 +16 24 1.93 0.0 Alhena, δ 7 20.1 +21 59 3.53 0.34 Wasat, ε 6 43.9 +25 08 2.98 1.4 Mebsuta, ζ 7 4.1 +20 34 3.79 0.79 Mekbuda, η 6 14.9 +22 30 3.28 1.6 Propus, κ 7 44.4 +24 24 3.57 0.93, λ 7 18.1 +16 32 3.58 0.11, μ 6 23.0 +22 31 2.88 1.64 Tejat, ξ 6 45.3 +12 54 3.36 0.43, τ 7 11.1 +30 15 4.41 1.26|β-α-τ-ε-μ-η β-κ-δ-ζ-γ δ-λ-ξ
Gru|Grus|Gruis|α 22 8.2 -46 58 1.74 -0.13 Alnair, β 22 42.7 -46 53 2.10 1.6 Tiaki, γ 21 53.9 -37 22 3.01 -0.12, δ 22 29.3 -43 30 3.97 1.03, ε 22 48.6 -51 19 3.49 0.08, ζ 23 0.9 -52 45 4.12 0.98|γ-δ-β-ε-ζ δ-α
Her|Hercules|Herculis|α 17 14.6 +14 23 3.08 1.44 Rasalgethi, β 16 30.2 +21 29 2.77 0.94 Kornephoros, γ 16 21.9 +19 09 3.75 0.27, δ 17 15.0 +24 50 3.14 0.08 Sarin, ε 17 0.3 +30 56 3.92 -0.01, ζ 16 41.3 +31 36 2.81 0.65, η 16 42.9 +38 55 3.53 0.92, θ 17 56.3 +37 15 3.86 1.35, ι 17 39.5 +46 00 3.80 -0.18, μ 17 46.5 +27 43 3.42 0.75, ξ 17 57.8 +29 15 3.70 0.94, ο 18 7.5 +28 46 3.83 -0.03, π 17 15.0 +36 49 3.16 1.44, σ 16 34.1 +42 26 4.20 -0.01, τ 16 19.7 +46 19 3.89 -0.15|α-δ-ε-ζ-β-γ ε-π-η-ζ π-θ-ι η-σ-τ δ-μ-ξ-ο
Hor|Horologium|Horologii|α 4 14.0 -42 18 3.86 1.1|
Hya|Hydra|Hydrae|α 9 27.6 -8 40 1.98 1.44 Alphard, β 11 52.9 -33 54 4.28 -0.1, γ 13 18.9 -23 10 3.00 0.92, δ 8 37.7 +5 42 4.16 0.0, ε 8 46.8 +6 25 3.38 0.68, ζ 8 55.4 +5 57 3.11 1.0, θ 9 14.4 +2 19 3.88 -0.06, λ 10 10.6 -12 21 3.61 1.01, μ 10 26.1 -16 50 3.81 1.48, ν 10 49.6 -16 12 3.11 1.25, ξ 11 33.0 -31 51 3.54 0.94, π 14 6.4 -26 41 3.27 1.12|δ-ε-ζ-θ-α-λ-μ-ν-ξ-β-γ-π
Hyi|Hydrus|Hydri|α 1 58.8 -61 34 2.86 0.28, β 0 25.8 -77 15 2.80 0.62, γ 3 47.2 -74 14 3.24 1.62|α-β-γ-α
Ind|Indus|Indi|α 20 37.6 -47 17 3.11 1.0, β 20 54.8 -58 27 3.65 1.25|α-β
Lac|Lacerta|Lacertae|α 22 31.3 +50 17 3.77 0.01, β 22 23.6 +52 14 4.43 1.02, 1 22 16.0 +37 45 4.13 1.46|β-α-1
Leo|Leo|Leonis|α 10 8.4 +11 58 1.35 -0.11 Regulus, β 11 49.1 +14 34 2.14 0.09 Denebola, γ 10 20.0 +19 50 2.01 1.15 Algieba, δ 11 14.1 +20 31 2.56 0.12 Zosma, ε 9 45.9 +23 46 2.98 0.8, ζ 10 16.7 +23 25 3.44 0.31 Adhafera, η 10 7.3 +16 46 3.52 -0.03, θ 11 14.2 +15 26 3.34 -0.01 Chertan, μ 9 52.8 +26 00 3.88 1.22|ε-μ-ζ-γ-η-α-θ-β-δ-γ δ-θ
Lep|Lepus|Leporis|α 5 32.7 -17 49 2.58 0.21 Arneb, β 5 28.2 -20 46 2.84 0.82 Nihal, γ 5 44.5 -22 27 3.60 0.47, δ 5 51.3 -20 53 3.81 0.99, ε 5 5.5 -22 22 3.19 1.46, ζ 5 47.0 -14 49 3.55 0.1, η 5 56.4 -14 10 3.71 0.33, μ 5 12.9 -16 12 3.31 -0.11|μ-α-β-ε-μ β-γ-δ-ζ-α ζ-η
Lib|Libra|Librae|α 14 50.9 -16 02 2.75 0.15 Zubenelgenubi, β 15 17.0 -9 23 2.61 -0.11 Zubeneschamali, γ 15 35.5 -14 47 3.91 1.01, σ 15 4.1 -25 17 3.29 1.7 Brachium, τ 15 38.7 -29 47 3.66 -0.17, υ 15 37.0 -28 08 3.58 1.38|α-β-γ-υ-τ σ-α-γ
LMi|Leo Minor|Leonis Minoris|β 10 27.9 +36 42 4.21 0.9, 46 10 53.3 +34 13 3.83 1.04|β-46
Lup|Lupus|Lupi|α 14 41.9 -47 23 2.30 -0.2, β 14 58.5 -43 08 2.68 -0.22, γ 15 35.1 -41 10 2.78 -0.2, δ 15 21.4 -40 39 3.22 -0.22, ε 15 22.7 -44 41 3.37 -0.18, ζ 15 12.3 -52 06 3.41 0.92, η 16 0.1 -38 24 3.41 -0.22, φ 15 21.8 -36 16 3.56 1.54|η-γ-δ-β-α-ζ-ε-γ δ-φ
Lyn|Lynx|Lyncis|α 9 21.1 +34 24 3.13 1.55, 38 9 18.8 +36 48 3.82 0.06|α-38
Lyr|Lyra|Lyrae|α 18 36.9 +38 47 0.03 0.0 Vega, β 18 50.1 +33 22 3.45 0.0 Sheliak, γ 18 58.9 +32 41 3.24 -0.05 Sulafat, δ 18 54.5 +36 54 4.30 1.68, ε 18 44.3 +39 40 3.90 0.17, ζ 18 44.8 +37 36 4.36 0.19|α-ε-ζ-α ζ-β-γ-δ-ζ
Mon|Monoceros|Monocerotis|α 7 41.2 -9 33 3.93 1.02, β 6 28.8 -7 02 3.76 -0.1, γ 6 14.9 -6 16 3.98 1.32, δ 7 11.9 -0 30 4.15 -0.01|α-δ-β-γ
Mus|Musca|Muscae|α 12 37.2 -69 08 2.69 -0.2, β 12 46.3 -68 06 3.05 -0.18, γ 12 32.5 -72 08 3.87 -0.15, δ 13 2.3 -71 33 3.62 1.18, λ 11 45.6 -66 44 3.64 0.16|λ-α-β-δ-γ-α
Nor|Norma|Normae|γ 16 19.8 -50 09 4.02 1.08|
Oct|Octans|Octantis|β 22 46.1 -81 23 4.15 0.2, δ 14 26.9 -83 40 4.32 1.31, ν 21 41.5 -77 23 3.76 1.0|ν-β-δ-ν
Oph|Ophiuchus|Ophiuchi|α 17 34.9 +12 34 2.08 0.15 Rasalhague, β 17 43.5 +4 34 2.77 1.16 Cebalrai, γ 17 47.9 +2 42 3.75 0.04, δ 16 14.3 -3 42 2.74 1.58 Yed Prior, ε 16 18.3 -4 42 3.24 0.96 Yed Posterior, ζ 16 37.2 -10 34 2.56 0.02, η 17 10.4 -15 43 2.43 0.06 Sabik, θ 17 22.0 -25 00 3.27 -0.22, κ 16 57.7 +9 23 3.20 1.15, λ 16 30.9 +1 59 3.82 0.01, ν 17 59.0 -9 46 3.34 0.99|α-κ-λ-δ-ε-ζ-η-θ η-γ-β-α γ-ν
Ori|Orion|Orionis|α 5 55.2 +7 24 0.50 1.85 Betelgeuse, β 5 14.5 -8 12 0.12 -0.03 Rigel, γ 5 25.1 +6 21 1.64 -0.22 Bellatrix, δ 5 32.0 -0 18 2.23 -0.22 Mintaka, ε 5 36.2 -1 12 1.70 -0.19 Alnilam, ζ 5 40.8 -1 57 1.77 -0.21 Alnitak, η 5 24.5 -2 24 3.36 -0.17, ι 5 35.4 -5 55 2.77 -0.24, κ 5 47.8 -9 40 2.06 -0.17 Saiph, λ 5 35.1 +9 56 3.30 -0.18 Meissa, μ 6 2.4 +9 39 4.12 0.16, ν 6 7.6 +14 46 4.42 -0.17, ξ 6 11.9 +14 13 4.48 -0.18, π 4 49.8 +6 58 3.19 0.45|α-γ-δ-ε-ζ-α ζ-κ-β-δ α-λ-γ-π α-μ-ξ-ν
Pav|Pavo|Pavonis|α 20 25.6 -56 44 1.94 -0.2 Peacock, β 20 45.0 -66 12 3.42 0.16, δ 20 8.7 -66 11 3.56 0.76, ε 20 0.6 -72 55 3.96 -0.03, ζ 18 43.0 -71 26 4.01 1.14, η 17 45.7 -64 43 3.62 1.19, λ 18 52.2 -62 11 4.22 -0.14, ξ 18 23.2 -61 30 4.36 1.48|α-β-δ-α δ-λ-ξ-η δ-ε-ζ-η
Peg|Pegasus|Pegasi|α 23 4.8 +15 12 2.49 -0.04 Markab, β 23 3.8 +28 05 2.42 1.67 Scheat, γ 0 13.2 +15 11 2.83 -0.23 Algenib, ε 21 44.2 +9 53 2.39 1.53 Enif, ζ 22 41.5 +10 50 3.40 -0.09 Homam, η 22 43.0 +30 13 2.94 0.86 Matar, θ 22 10.2 +6 12 3.53 0.08 Biham, ι 22 7.0 +25 21 3.76 0.44, μ 22 50.0 +24 36 3.48 0.93|α-β-αAnd-γ-α-ζ-θ-ε β-η β-μ-ι
Per|Perseus|Persei|α 3 24.3 +49 52 1.79 0.48 Mirfak, β 3 8.2 +40 57 2.12 -0.05 Algol, γ 3 4.8 +53 30 2.93 0.7, δ 3 42.9 +47 47 3.01 -0.13, ε 3 57.9 +40 01 2.89 -0.18, ζ 3 54.1 +31 53 2.85 0.12, η 2 50.7 +55 54 3.76 1.68, κ 3 9.5 +44 51 3.80 0.98, ξ 3 59.0 +35 47 4.04 0.01, ο 3 44.3 +32 17 3.83 0.05, ρ 3 5.2 +38 50 3.39 1.65|η-γ-α-δ-ε-ξ-ζ-ο α-κ-β-ρ
Phe|Phoenix|Phoenicis|α 0 26.3 -42 18 2.39 1.09 Ankaa, β 1 6.1 -46 43 3.31 0.89, γ 1 28.4 -43 19 3.41 1.57, δ 1 31.3 -49 04 3.95 0.99, ε 0 9.4 -45 45 3.88 1.03, ζ 1 8.4 -55 15 3.92 -0.08|ε-α-β-γ-δ-ζ-β
Pic|Pictor|Pictoris|α 6 48.2 -61 56 3.27 0.21, β 5 47.3 -51 04 3.85 0.17|α-β
PsA|Piscis Austrinus|Piscis Austrini|α 22 57.7 -29 37 1.16 0.09 Fomalhaut, β 22 31.5 -32 21 4.29 0.01, γ 22 52.5 -32 53 4.46 -0.04, ε 22 40.7 -27 03 4.17 -0.11, ι 21 44.9 -33 02 4.34 -0.05|α-ε-ι-β-γ-α
Psc|Pisces|Piscium|α 2 2.0 +2 46 3.82 0.03 Alrescha, γ 23 17.2 +3 17 3.69 0.92, δ 0 48.7 +7 35 4.43 1.5, ε 1 2.9 +7 53 4.28 0.96, η 1 31.5 +15 21 3.62 0.97, θ 23 28.0 +6 23 4.28 1.07, ι 23 39.9 +5 38 4.13 0.51, κ 23 26.9 +1 15 4.94 0.03, λ 23 42.0 +1 47 4.50 0.2, ν 1 41.4 +5 29 4.44 1.36, ο 1 45.4 +9 09 4.26 0.96, ω 23 59.3 +6 52 4.01 0.42|γ-θ-ι-ω-δ-ε-ν-α-ο-η ι-λ-κ-γ
Pup|Puppis|Puppis|ζ 8 3.6 -40 00 2.25 -0.26 Naos, ν 6 37.8 -43 12 3.17 -0.11, ξ 7 49.3 -24 52 3.34 1.24, π 7 17.1 -37 06 2.70 1.62, ρ 8 7.5 -24 18 2.81 0.43 Tureis, σ 7 29.2 -43 18 3.25 1.51, τ 6 49.9 -50 37 2.93 1.2|ζ-ρ-ξ-π-ν-τ-σ-ζ
Ret|Reticulum|Reticuli|α 4 14.4 -62 28 3.35 0.91, β 3 44.2 -64 48 3.85 1.13|α-β
Scl|Sculptor|Sculptoris|α 0 58.6 -29 21 4.31 -0.16|
Sco|Scorpius|Scorpii|α 16 29.4 -26 26 0.96 1.83 Antares, β 16 5.4 -19 48 2.62 -0.07 Acrab, δ 16 0.3 -22 37 2.32 -0.12 Dschubba, ε 16 50.2 -34 18 2.29 1.15 Larawag, ζ 16 54.6 -42 22 3.62 1.37, η 17 12.2 -43 14 3.33 0.41, θ 17 37.3 -43 00 1.87 0.4 Sargas, ι 17 47.6 -40 08 3.03 0.51, κ 17 42.5 -39 02 2.41 -0.22, λ 17 33.6 -37 06 1.63 -0.22 Shaula, μ 16 51.9 -38 03 3.04 -0.2, π 15 58.9 -26 07 2.89 -0.19, σ 16 21.2 -25 36 2.89 0.13, τ 16 35.9 -28 13 2.82 -0.25, υ 17 30.8 -37 18 2.69 -0.22 Lesath|β-δ-π δ-σ-α-τ-ε-μ-ζ-η-θ-ι-κ-λ-υ
Sct|Scutum|Scuti|α 18 35.2 -8 15 3.85 1.33, β 18 47.2 -4 45 4.22 1.1|α-β
Ser|Serpens|Serpentis|α 15 44.3 +6 26 2.65 1.17 Unukalhai, β 15 46.2 +15 25 3.67 0.06, γ 15 56.5 +15 40 3.85 0.48, δ 15 34.8 +10 32 3.80 0.26, ε 15 50.8 +4 29 3.71 0.15, η 18 21.3 -2 54 3.26 0.94, θ 18 56.2 +4 12 4.03 0.17, κ 15 48.7 +18 08 4.09 1.62, μ 15 49.6 -3 26 3.53 -0.04, ξ 17 37.6 -15 24 3.54 0.26|β-κ-γ-β-δ-α-ε-μ-δOph ηOph-ξ-η-θ
Sex|Sextans|Sextantis|α 10 7.9 -0 22 4.49 -0.04|
Sge|Sagitta|Sagittae|α 19 40.1 +18 01 4.37 0.78, β 19 41.0 +17 29 4.37 1.05, γ 19 58.8 +19 30 3.47 1.57, δ 19 47.4 +18 32 3.82 1.41|γ-δ-α δ-β
Sgr|Sagittarius|Sagittarii|α 19 23.9 -40 37 3.97 -0.1 Rukbat, γ 18 5.8 -30 25 2.99 1.0 Alnasl, δ 18 21.0 -29 50 2.70 1.38 Kaus Media, ε 18 24.2 -34 23 1.85 -0.03 Kaus Australis, ζ 19 2.6 -29 53 2.59 0.08 Ascella, η 18 17.6 -36 46 3.11 1.56, λ 18 28.0 -25 25 2.81 1.04 Kaus Borealis, μ 18 13.8 -21 04 3.86 0.23, ξ 18 57.7 -21 06 3.51 1.18, ο 19 4.7 -21 44 3.77 1.01, π 19 9.8 -21 01 2.89 0.35 Albaldah, σ 18 55.3 -26 18 2.02 -0.22 Nunki, τ 19 6.9 -27 40 3.32 1.19, φ 18 45.7 -26 59 3.17 -0.11|γ-ε-ζ-τ-σ-φ-δ-γ δ-ε-η δ-λ-φ-ζ λ-μ σ-ξ-ο-π
Tau|Taurus|Tauri|α 4 35.9 +16 31 0.85 1.54 Aldebaran, β 5 26.3 +28 36 1.65 -0.13 Elnath, γ 4 19.8 +15 38 3.65 0.99, δ 4 22.9 +17 33 3.76 0.98, ε 4 28.6 +19 11 3.53 1.01 Ain, ζ 5 37.6 +21 09 3.00 -0.19 Tianguan, η 3 47.5 +24 06 2.87 -0.09 Alcyone, θ 4 28.7 +15 52 3.40 0.18, λ 4 0.7 +12 29 3.47 -0.12, 17 3 44.9 +24 07 3.70 -0.11 Electra, 20 3 45.8 +24 22 3.87 -0.07 Maia, 23 3 46.3 +23 57 4.18 -0.06 Merope, 27 3 49.2 +24 03 3.63 -0.09 Atlas|β-ε-δ-γ-θ-α-ζ γ-λ
Tel|Telescopium|Telescopii|α 18 27.0 -45 58 3.51 -0.17, ζ 18 28.8 -49 04 4.13 1.02|α-ζ
TrA|Triangulum Australe|Trianguli Australis|α 16 48.7 -69 02 1.92 1.44 Atria, β 15 55.1 -63 26 2.85 0.29, γ 15 18.9 -68 41 2.89 0.0|α-β-γ-α
Tri|Triangulum|Trianguli|α 1 53.1 +29 35 3.41 0.49, β 2 9.5 +34 59 3.00 0.14, γ 2 17.3 +33 51 4.01 0.02|α-β-γ-α
Tuc|Tucana|Tucanae|α 22 18.5 -60 16 2.86 1.39, β 0 31.5 -62 58 3.70 -0.05, γ 23 17.4 -58 14 3.99 0.4, ζ 0 20.1 -64 52 4.23 0.58|α-γ-β-ζ
UMa|Ursa Major|Ursae Majoris|α 11 3.7 +61 45 1.79 1.07 Dubhe, β 11 1.8 +56 23 2.37 -0.02 Merak, γ 11 53.8 +53 42 2.44 0.0 Phecda, δ 12 15.4 +57 02 3.31 0.08 Megrez, ε 12 54.0 +55 58 1.77 -0.02 Alioth, ζ 13 23.9 +54 56 2.06 0.02 Mizar, η 13 47.5 +49 19 1.86 -0.19 Alkaid, θ 9 32.9 +51 41 3.17 0.46, ι 8 59.2 +48 02 3.14 0.19 Talitha, κ 9 3.6 +47 09 3.60 0.0, λ 10 17.1 +42 55 3.45 0.03 Tania Borealis, μ 10 22.3 +41 30 3.05 1.59 Tania Australis, ν 11 18.5 +33 06 3.48 1.4 Alula Borealis, ξ 11 18.2 +31 32 3.79 0.59 Alula Australis, ο 8 30.3 +60 43 3.36 0.84 Muscida, υ 9 51.0 +59 02 3.80 0.28, χ 11 46.1 +47 47 3.71 1.18, ψ 11 9.7 +44 30 3.01 1.14, 23 9 31.5 +63 04 3.67 0.33|α-β-γ-δ-α δ-ε-ζ-η α-23-ο-υ-β υ-θ-ι θ-κ γ-χ-ψ-μ-λ χ-ν-ξ
UMi|Ursa Minor|Ursae Minoris|α 2 31.8 +89 15.8 2.02 0.6 Polaris, β 14 50.7 +74 09 2.08 1.47 Kochab, γ 15 20.7 +71 50 3.05 0.05 Pherkad, δ 17 32.2 +86 35 4.36 0.02, ε 16 46.0 +82 02 4.23 0.89, ζ 15 44.1 +77 48 4.32 0.04, η 16 17.5 +75 45 4.95 0.37|α-δ-ε-ζ-β-γ-η-ζ
Vel|Vela|Velorum|γ 8 9.5 -47 20 1.78 -0.22, δ 8 44.7 -54 43 1.96 0.04 Alsephina, κ 9 22.1 -55 01 2.50 -0.18 Markeb, λ 9 8.0 -43 26 2.21 1.66 Suhail, μ 10 46.8 -49 25 2.69 0.9, φ 9 56.9 -54 34 3.54 -0.08, ψ 9 30.7 -40 28 3.60 0.36|γ-δ-κ-φ-μ-ψ-λ-γ
Vir|Virgo|Virginis|α 13 25.2 -11 10 0.98 -0.23 Spica, β 11 50.7 +1 46 3.61 0.55 Zavijava, γ 12 41.7 -1 27 2.74 0.36 Porrima, δ 12 55.6 +3 24 3.38 1.58, ε 13 2.2 +10 58 2.83 0.94 Vindemiatrix, ζ 13 34.7 -0 36 3.37 0.11 Heze, η 12 19.9 -0 40 3.89 0.02, θ 13 9.9 -5 32 4.38 -0.01, ι 14 16.0 -6 00 4.08 0.52, κ 14 12.9 -10 16 4.19 1.33, μ 14 43.1 -5 39 3.88 0.38, τ 14 1.6 +1 33 4.26 0.1, 109 14 46.2 +1 54 3.72 -0.01|β-η-γ-δ-ε γ-θ-α-κ-ι-μ δ-ζ-τ-109
Vol|Volans|Volantis|β 8 25.7 -66 08 3.77 1.13, γ 7 8.7 -70 30 3.60 1.04|β-γ
Vul|Vulpecula|Vulpeculae|α 19 28.7 +24 40 4.44 1.5|`;

// What moves enough to be seen: thousandths of an arcsecond a year in right ascension (along the circle) and declination.
const MOVES = Object.fromEntries('αBoo -1093 -2000, αCMa -546 -1223, αCMi -717 -1037, αCen -3620 700, αAql 536 385, αLyr 201 286, αAur 75 -427, βGem -626 -46, αGem -206 -148, αTau 63 -189, βLeo -499 -114, αPsA 329 -164, θCen -519 -518, αOph 110 -223, τCet -1722 854, βHyi 2220 324, ηCas 1087 -559, βCas 523 -180, εEri -976 18, θUMa -947 -536'
    .split(', ').map((s) => { const [id, ra, dec] = s.split(' '); return [id, [Number(ra), Number(dec)]]; }));

/** Every star: { id: 'αLyr', letter, con, name, ra, dec (degrees, 2000), mag, bv, pmRa, pmDec }. */
export const STARS = [];
/** Every constellation: { code, name, genitive, stars, lines: [[star, star], ...], at: { ra, dec } }. */
export const CONSTELLATIONS = [];
const byId = new Map(), byName = new Map(), byCode = new Map();
for (const row of SKY.trim().split('\n')) {
    const [code, name, genitive, stars] = row.split('|'), con = { code, name, genitive, stars: [], lines: [], at: null };
    for (const text of stars.split(',')) {
        const [letter, h, m, d, min, mag, bv, ...called] = text.trim().split(/\s+/), id = letter + code, dec = (Math.abs(Number(d)) + Number(min) / 60) * (d[0] === '-' ? -1 : 1), [pmRa, pmDec] = MOVES[id] || [0, 0];
        const star = { id, letter, con: code, name: called.join(' '), ra: (Number(h) + Number(m) / 60) * 15, dec, mag: Number(mag), bv: Number(bv), pmRa, pmDec };
        STARS.push(star); con.stars.push(star); byId.set(id, star);
        if (star.name) byName.set(star.name.toLowerCase(), star);
    }
    const [ra, dec] = toAngles(con.stars.map((s) => fromAngles(s.ra, s.dec)).reduce((a, b) => a.map((x, i) => x + b[i])));
    con.at = { ra, dec };
    CONSTELLATIONS.push(con); byCode.set(code, con);
}
for (const row of SKY.trim().split('\n')) {
    const [code, , , , lines] = row.split('|'), con = byCode.get(code);
    for (const chain of lines.trim().split(' ').filter(Boolean)) {
        const ids = chain.split('-').map((x) => { const s = byId.get(x) || byId.get(x + code); if (!s) throw new Error(`sky: the figure of ${code} asks for ${x}`); return s; });
        for (let i = 1; i < ids.length; i++) con.lines.push([ids[i - 1], ids[i]]);
    }
}
STARS.sort((a, b) => a.mag - b.mag);
/** Fainter ones in some figures, in the same form: for pictures that go near. They are not in STARS; `findStar` knows them. */
export const FAINT = FAINT_TEXT.trim().split('\n').flatMap((row) => {
    const [code, stars] = row.split('|');
    return stars.split(',').map((text) => {
        const [letter, h, m, d, min, mag, bv, name = ''] = text.trim().split(/\s+/), id = letter + code, star = { id, letter, con: code, name, ra: (Number(h) + Number(m) / 60) * 15, dec: (Math.abs(Number(d)) + Number(min) / 60) * (d[0] === '-' ? -1 : 1), mag: Number(mag), bv: Number(bv), pmRa: 0, pmDec: 0 };
        if (byId.has(id)) throw new Error(`sky: ${id} is there twice`);
        byId.set(id, star);
        if (name) byName.set(name.toLowerCase(), star);
        return star;
    });
});

const GREEK = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω' };
const plain = (s) => s.toLowerCase().replace(/ö/g, 'o');
/** A star by 'Vega', 'α Lyr', 'αLyr' or 'Alpha Lyrae'; undefined when there is none. */
export function findStar(text) {
    const name = String(text).trim(), known = byName.get(name.toLowerCase()) || byId.get(name.replace(/\s+/g, ''));
    if (known) return known;
    const [first, ...rest] = plain(name).split(/\s+/), letter = GREEK[first] || first, con = CONSTELLATIONS.find((c) => plain(c.genitive) === rest.join(' ') || c.code.toLowerCase() === rest.join(' '));
    return con && byId.get(letter + con.code);
}
/** A constellation by its name or code; undefined when there is none. */
export const findConstellation = (text) => CONSTELLATIONS.find((c) => plain(c.name) === plain(String(text)) || c.code.toLowerCase() === String(text).toLowerCase());
/** 'Vega', or 'γ Lyrae' for a star without a name of its own. */
export const starTitle = (s) => s.name || `${s.letter} ${byCode.get(s.con).genitive}`;
export const constellationOf = (star) => byCode.get(star.con);

/** The colour of a star by its B-V, as the eye has it: hardly any. `strong` 1 is as hot bodies are, 0 white. */
export function starColor(bv, strong = 0.7) {
    const kelvin = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), t = Math.max(20, Math.min(400, kelvin / 100));
    // A fit to black bodies on a screen.
    const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332, g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755, b = t >= 66 ? 255 : 138.52 * Math.log(t - 10) - 305.04;
    return `rgb(${[r, g, b].map((c) => Math.round(255 + (Math.max(0, Math.min(255, c)) - 255) * strong)).join(', ')})`;
}

// ---- the Milky Way ----------------------------------------------------------------------------------------------------------

// Along the galactic equator: longitude, the middle of the band and its half width, in degrees, as it looks to the eye.
const BAND = [[0, -1, 13], [15, -1, 12], [30, 0, 11], [45, 1, 9.5], [60, 1, 9], [75, 1, 10], [90, 0, 9], [105, 0, 8], [120, 0, 7.5], [135, -1, 7], [150, -1, 6], [165, -1, 5.5], [180, 0, 5.5], [195, 0, 6], [210, -1, 6.5], [225, -2, 7], [240, -2, 7.5], [255, -2, 7.5], [270, -1, 7.5], [285, -1, 8], [300, 0, 8], [315, 0, 9], [330, 0, 11], [345, -1, 13]];
// The dark lane from Cygnus to Centaurus: longitude (falling through 0), latitude of its middle, half width.
const RIFT = [[82, 1, 0.3], [74, 1, 1.2], [64, 1, 1.6], [54, 1, 1.8], [44, 1.5, 2.2], [34, 3, 2.6], [24, 4, 3], [14, 3.5, 3], [4, 2, 2.6], [354, 1.5, 2.6], [344, 1, 2.2], [334, 0.5, 1.8], [324, 0, 1.4], [314, 0, 0.8], [308, 0, 0.3]];
const along = (l) => { const k = Math.floor(wrap(l) / 15), [, b, w] = BAND[k], [, b2, w2] = BAND[(k + 1) % 24], f = wrap(l) / 15 - k, s = f * f * (3 - 2 * f); return [b + (b2 - b) * s, w + (w2 - w) * s]; };
// Ragged edges, always the same ones.
const ragged = (l, side) => 1 + 0.12 * Math.sin(5 * l * DEG + side) + 0.08 * Math.sin(11 * l * DEG + 2.1 * side) + 0.06 * Math.sin(23 * l * DEG + 3.7 * side);

/**
 * The Milky Way as rings of { ra, dec } for 2000: [{ level, sides: [north, south] }] from the faint outside in, level 0 to 1; the band lies between
 * its two sides, each a closed ring about the sky. `rift` is the dark lane, one ring.
 */
export function milkyWay({ step = 5 } = {}) {
    const levels = [1, 0.68, 0.36].map((k, n) => ({ level: (n + 1) / 3, sides: [1, -1].map((side) => { const ring = []; for (let l = 0; l < 360; l += step) { const [b, w] = along(l); ring.push(fromGalactic(l, b + side * w * k * ragged(l, side + n))); } return ring; }) }));
    const rift = [...RIFT.map(([l, b, w]) => fromGalactic(l, b + w)), ...RIFT.slice().reverse().map(([l, b, w]) => fromGalactic(l, b - w))];
    return { levels, rift };
}
/** How much of the Milky Way the dark lane hides in a direction, 0 to 1. */
export function darkness(l, b) {
    const x = l > 200 ? l - 360 : l, at = (r) => (r[0] > 200 ? r[0] - 360 : r[0]), k = RIFT.findIndex((r) => at(r) <= x);
    if (k < 1) return 0;
    const [p, q] = [RIFT[k - 1], RIFT[k]], f = (at(p) - x) / (at(p) - at(q)), d = (b - p[1] - (q[1] - p[1]) * f) / (p[2] + (q[2] - p[2]) * f);
    return Math.max(0, 1 - d * d);
}
/** How bright the Milky Way is in a direction, 0 to 1. */
export function milkiness(l, b) { const [mid, wide] = along(l), d = Math.abs(b - mid) / wide; return Math.max(0, 1 - d * d) * (0.55 + 0.45 * Math.cos(l * DEG) ** 2 * (Math.cos(l * DEG) > 0 ? 1 : 0.2)); }
