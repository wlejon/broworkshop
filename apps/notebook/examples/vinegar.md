# How sour is vinegar

Vinegar is acetic acid in water. How much is in it can be found by adding lye until all the acid is used up.

```chem {}
molecule CC(=O)O mark carboxylic acid -- acetic acid
```

## What happens

The acid gives its proton to the hydroxide, one to one:

```chem {}
steps CH3COOH + NaOH -> NaCH3COO + H2O
```

## The titration

The vinegar is thinned with water, and 25 mL of that is taken. How strong it is can be set here:

```slider {}
c = 0.08 from 0.02 to 0.2 step 0.01 unit mol/L -- Acetic acid in the thinned vinegar
```

```chem {}
curve := titrate 25 mL of {c} mol/L CH3COOH with 0.1 mol/L NaOH
```

Lye goes in slowly at first without much effect, because the mixture of the acid and its salt holds the pH: it is a buffer. Then a single drop carries it upward. The jump is where the acid has run out, and it does not lie at pH 7, since the acetate that is left is a weak base.

## Before the first drop

```chem {}
steps sour := pH {c} mol/L CH3COOH
```

The pH is {=sour.toFixed(2)}. A strong acid of the same concentration would have {=(-Math.log10(c)).toFixed(2)}: only one molecule in {=Math.round(c / 10 ** -sour)} has given up its proton.

## How much acid that is

```chem {}
react CH3COOH + NaOH -> NaCH3COO + H2O with 25 mL of {c} mol/L CH3COOH
```
