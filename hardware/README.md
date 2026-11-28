# Hardware

FreeCAD sources, exported STLs/3MFs and print notes for the workstation (Bambu Lab A1).

Suggested layout:
```
hardware/
├── cad/        *.FCStd (keep dimensions in a spreadsheet/varset for parametric tube grid)
├── export/     *.3mf / *.stl
└── notes.md    print settings, tested clearances, iterations
```

## To determine (measure before modelling)
- Bead tube: outer diameter, length and cap shape, so the bore = OD plus clearance can be fixed. Print a small test strip with a few clearances before the full grid.
- Grid: rows × columns and pitch (must match the app's Settings grid; positions labelled A1…)
- NFC tag recess: tag diameter/thickness + location (see `../docs/nfc-and-hosting.md`)
- Label strip for row letters and column numbers, so the physical position matches the app

## Iteration log
| # | Change | Result | Decision |
|---|--------|--------|----------|
|   |        |        |          |
