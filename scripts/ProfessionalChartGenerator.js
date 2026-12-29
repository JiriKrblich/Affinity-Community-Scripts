// version: 4.0.2
"use strict";

const { app } = require("/application");
const { Dialog, DialogResult } = require("/dialog");
const { Document, NewDocumentOptions } = require("/document");
const { UnitType } = require("/units");
const { Colour } = require("/colours");
const { FillDescriptor, SolidFill } = require("/fills");
const { ShapeNodeDefinition } = require("/nodes");
const { Shape, ShapeType } = require("/shapes");
const { Rectangle } = require("/geometry");
const { BlendMode } = require("affinity:common");
const { AddChildNodesCommandBuilder, NodeChildType } = require("/commands");
const { File } = require("/fs");

// ============================================================
// PROFESSIONAL COLOR PALETTES
// ============================================================

const COLOR_PALETTES = {
  // Original Chart.js palette
  CHART_JS: {
    name: "Chart.js Original",
    colors: [
      { r: 255, g: 99, b: 132, alpha: 255 }, // Red
      { r: 54, g: 162, b: 235, alpha: 255 }, // Blue
      { r: 255, g: 206, b: 86, alpha: 255 }, // Yellow
      { r: 75, g: 192, b: 192, alpha: 255 }, // Turquoise
      { r: 153, g: 102, b: 255, alpha: 255 }, // Purple
      { r: 255, g: 159, b: 64, alpha: 255 }, // Orange
      { r: 255, g: 99, b: 255, alpha: 255 }, // Pink
      { r: 99, g: 255, b: 132, alpha: 255 }, // Green
    ],
  },
  // Corporate Palette (BUSCOLOG)
  CORPORATE: {
    name: "BUSCOLOG Corporate",
    colors: [
      { r: 18, g: 48, b: 136, alpha: 255 }, // Navy blue
      { r: 255, g: 223, b: 5, alpha: 255 }, // Yellow
      { r: 0, g: 112, b: 192, alpha: 255 }, // Sky blue
      { r: 255, g: 128, b: 0, alpha: 255 }, // Orange
      { r: 112, g: 48, b: 160, alpha: 255 }, // Purple
      { r: 0, g: 176, b: 80, alpha: 255 }, // Green
    ],
  },
  // Soft Pastel palette
  PASTEL: {
    name: "Soft Pastel",
    colors: [
      { r: 255, g: 179, b: 186, alpha: 255 }, // Pink
      { r: 255, g: 223, b: 186, alpha: 255 }, // Peach
      { r: 255, g: 255, b: 186, alpha: 255 }, // Yellow
      { r: 186, g: 255, b: 201, alpha: 255 }, // Green
      { r: 186, g: 225, b: 255, alpha: 255 }, // Blue
      { r: 216, g: 191, b: 255, alpha: 255 }, // Lavender
      { r: 255, g: 191, b: 216, alpha: 255 }, // Light pink
    ],
  },
  // Vibrant palette
  VIBRANT: {
    name: "Vibrant",
    colors: [
      { r: 255, g: 59, b: 48, alpha: 255 }, // Bright red
      { r: 255, g: 149, b: 0, alpha: 255 }, // Orange
      { r: 255, g: 204, b: 0, alpha: 255 }, // Yellow
      { r: 52, g: 199, b: 89, alpha: 255 }, // Green
      { r: 0, g: 122, b: 255, alpha: 255 }, // Blue
      { r: 88, g: 86, b: 214, alpha: 255 }, // Indigo
      { r: 175, g: 82, b: 222, alpha: 255 }, // Purple
    ],
  },
  // Monochrome palette
  MONOCHROME: {
    name: "Monochrome",
    colors: [
      { r: 30, g: 30, b: 30, alpha: 255 },
      { r: 70, g: 70, b: 70, alpha: 255 },
      { r: 110, g: 110, b: 110, alpha: 255 },
      { r: 150, g: 150, b: 150, alpha: 255 },
      { r: 190, g: 190, b: 190, alpha: 255 },
      { r: 230, g: 230, b: 230, alpha: 255 },
    ],
  },
  // Ocean palette
  OCEAN: {
    name: "Ocean",
    colors: [
      { r: 0, g: 119, b: 190, alpha: 255 }, // Deep blue
      { r: 0, g: 180, b: 216, alpha: 255 }, // Cyan
      { r: 72, g: 202, b: 228, alpha: 255 }, // Light blue
      { r: 144, g: 224, b: 239, alpha: 255 }, // Turquoise
      { r: 0, g: 150, b: 136, alpha: 255 }, // Ocean green
      { r: 0, g: 200, b: 83, alpha: 255 }, // Green
    ],
  },
  // Sunset palette
  SUNSET: {
    name: "Sunset",
    colors: [
      { r: 255, g: 94, b: 77, alpha: 255 }, // Coral
      { r: 255, g: 154, b: 0, alpha: 255 }, // Orange
      { r: 255, g: 207, b: 64, alpha: 255 }, // Yellow
      { r: 255, g: 99, b: 132, alpha: 255 }, // Pink
      { r: 218, g: 112, b: 214, alpha: 255 }, // Orchid
      { r: 147, g: 112, b: 219, alpha: 255 }, // Purple
    ],
  },
};

// ============================================================
// CHART TYPES
// ============================================================

const CHART_TYPES = {
  PIE: { id: "pie", name: "Pie Chart", icon: "🥧" },
  DOUGHNUT: { id: "doughnut", name: "Doughnut Chart", icon: "🍩" },
  BAR: { id: "bar", name: "Vertical Bar Chart", icon: "📊" },
  BAR_HORIZONTAL: {
    id: "barHorizontal",
    name: "Horizontal Bar Chart",
    icon: "📈",
  },
  LINE: { id: "line", name: "Line Chart", icon: "📉" },
  RADAR: { id: "radar", name: "Radar Chart", icon: "🕸️" },
};

// ============================================================
// FORMATTING OPTIONS
// ============================================================

const FORMAT_OPTIONS = {
  PERCENTAGE: "percentage",
  VALUE: "value",
  BOTH: "both",
};

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

function mkColour(rgba) {
  if (!rgba) return Colour.createDefault();
  return Colour.createRGBA8({
    r: rgba.r,
    g: rgba.g,
    b: rgba.b,
    alpha: rgba.alpha,
  });
}

function mkFill(rgba) {
  if (!rgba) return FillDescriptor.createNone();
  const solidFill = SolidFill.create(mkColour(rgba));
  return FillDescriptor.createSolid(solidFill, BlendMode.Normal);
}

function addRect(builder, x, y, w, h, fillRgba) {
  if (w <= 0 || h <= 0) return;
  const shape = Shape.create(ShapeType.Rectangle);
  const fill = fillRgba ? mkFill(fillRgba) : FillDescriptor.createNone();
  const shapeDef = ShapeNodeDefinition.create(
    shape,
    new Rectangle(x, y, w, h),
    fill,
    null,
    null,
    null,
  );
  builder.addNode(shapeDef);
}

function addLine(builder, x1, y1, x2, y2, strokeRgba, strokeWidth = 1) {
  if (Math.hypot(x2 - x1, y2 - y1) < 0.1) return;
  const { Curve, PolyCurve } = require("/geometry");
  const { PolyCurveNodeDefinition } = require("/nodes");
  const { LineStyleDescriptor } = require("/linestyle");
  const path = PolyCurve.create();
  path.addCurve(Curve.createLineXY(x1, y1, x2, y2));
  builder.addNode(PolyCurveNodeDefinition.create(
    path,
    FillDescriptor.createNone(),
    mkFill(strokeRgba),
    LineStyleDescriptor.createDefault(strokeWidth),
  ));
}

// ============================================================
// DRAWING A PIE SLICE
// ============================================================

function drawPieSlice(
  builder,
  centerX,
  centerY,
  radius,
  startDeg,
  endDeg,
  fillRgba,
) {
  if (endDeg <= startDeg) return;

  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;

  try {
    const shape = Shape.create(ShapeType.Pie);
    if (shape) {
      shape.startAngle = startRad;
      shape.endAngle = endRad;
      shape.innerRadius = 0;

      const bounds = {
        x: centerX - radius,
        y: centerY - radius,
        width: radius * 2,
        height: radius * 2,
      };

      const shapeDef = ShapeNodeDefinition.create(
        shape,
        new Rectangle(bounds.x, bounds.y, bounds.width, bounds.height),
        fillRgba ? mkFill(fillRgba) : null,
        null,
        null,
        null,
      );
      builder.addNode(shapeDef);
      return;
    }
  } catch (e) {
    // Fallback: polygon
  }

  // Alternative method with polygons
  const segments = Math.max(12, Math.floor((endDeg - startDeg) / 3));
  const points = [{ x: centerX, y: centerY }];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angleDeg = startDeg + (endDeg - startDeg) * t;
    const angleRad = (angleDeg * Math.PI) / 180;
    points.push({
      x: centerX + radius * Math.cos(angleRad),
      y: centerY + radius * Math.sin(angleRad),
    });
  }

  // Creating triangles
  for (let i = 1; i < points.length; i++) {
    const p1 = points[i - 1];
    const p2 = points[i];
    const width = Math.abs(p2.x - p1.x);
    const height = Math.abs(p2.y - p1.y);
    if (width > 0.3 && height > 0.3) {
      addRect(builder, p1.x, p1.y, width, height, fillRgba);
    }
  }
}

// ============================================================
// ADVANCED CHART FUNCTIONS
// ============================================================

function generatePieChart(builder, data, labels, config) {
  const { plot } = config.layout;
  const centerX = plot.x + plot.width / 2;
  const centerY = plot.y + plot.height / 2;
  const radius =
    Math.min(plot.width, plot.height) * (config.radius / 100) * 0.5;

  let total = data.reduce((sum, val) => sum + val, 0);
  let currentAngle = config.startAngle;
  const sectors = [];

  for (let i = 0; i < data.length; i++) {
    const angle = (data[i] / total) * 360;
    const color = config.palette[i % config.palette.length];

    drawPieSlice(
      builder,
      centerX,
      centerY,
      radius,
      currentAngle,
      currentAngle + angle,
      color,
    );

    sectors.push({
      label: labels[i],
      value: data[i],
      percentage: (data[i] / total) * 100,
      startAngle: currentAngle,
      endAngle: currentAngle + angle,
      color: color,
    });

    currentAngle += angle;
  }

  // Doughnut chart
  if (config.chartType === CHART_TYPES.DOUGHNUT.id && config.doughnutHole > 0) {
    const holeRadius = radius * (config.doughnutHole / 100);
    drawPieSlice(
      builder,
      centerX,
      centerY,
      holeRadius,
      0,
      360,
      config.backgroundColor || { r: 255, g: 255, b: 255, alpha: 255 },
    );
  }

  return sectors;
}

function generateBarChart(builder, data, labels, config) {
  const margin = config.margin;
  const chartX = margin.left;
  const chartY = margin.top;
  const chartWidth = config.width - margin.left - margin.right;
  const chartHeight = config.height - margin.top - margin.bottom;

  const maxValue = Math.max(...data, 1);
  const valueRange = maxValue - (config.minValue || 0);

  // Axes
  const axisX = chartX;
  const axisY = chartY + chartHeight;

  addLine(
    builder,
    axisX,
    chartY,
    axisX,
    axisY,
    config.axisColor,
    config.axisWidth,
  );
  addLine(
    builder,
    axisX,
    axisY,
    axisX + chartWidth,
    axisY,
    config.axisColor,
    config.axisWidth,
  );

  // Horizontal grid
  if (config.showGrid) {
    const gridLines = Math.min(10, Math.floor(chartHeight / 30));
    for (let i = 1; i <= gridLines; i++) {
      const y = axisY - (i / gridLines) * chartHeight;
      addLine(
        builder,
        axisX,
        y,
        axisX + chartWidth,
        y,
        config.gridColor,
        config.gridWidth,
      );
    }
  }

  // Bars
  const barCount = data.length;
  const barWidth = (chartWidth / barCount) * config.barWidthRatio;
  const barSpacing = (chartWidth / barCount) * (1 - config.barWidthRatio);

  const bars = [];
  for (let i = 0; i < barCount; i++) {
    const barHeight = (data[i] / maxValue) * chartHeight;
    const barX = axisX + i * (barWidth + barSpacing) + barSpacing / 2;
    const barY = axisY - barHeight;
    const color = config.palette[i % config.palette.length];

    addRect(builder, barX, barY, barWidth, barHeight, color);

    bars.push({
      label: labels[i],
      value: data[i],
      percentage: (data[i] / maxValue) * 100,
      x: barX,
      y: barY,
      width: barWidth,
      height: barHeight,
      color: color,
    });
  }

  return bars;
}

function generateHorizontalBarChart(builder, data, labels, config) {
  const margin = config.margin;
  const chartX = margin.left;
  const chartY = margin.top;
  const chartWidth = config.width - margin.left - margin.right;
  const chartHeight = config.height - margin.top - margin.bottom;

  const maxValue = Math.max(...data, 1);

  // Axes
  const axisX = chartX;
  const axisY = chartY + chartHeight;

  addLine(
    builder,
    axisX,
    chartY,
    axisX,
    axisY,
    config.axisColor,
    config.axisWidth,
  );
  addLine(
    builder,
    axisX,
    axisY,
    axisX + chartWidth,
    axisY,
    config.axisColor,
    config.axisWidth,
  );

  // Horizontal bars
  const barCount = data.length;
  const barHeight = (chartHeight / barCount) * config.barWidthRatio;
  const barSpacing = (chartHeight / barCount) * (1 - config.barWidthRatio);

  const bars = [];
  for (let i = 0; i < barCount; i++) {
    const barWidth = (data[i] / maxValue) * chartWidth;
    const barY = chartY + i * (barHeight + barSpacing) + barSpacing / 2;
    const barX = axisX;
    const color = config.palette[i % config.palette.length];

    addRect(builder, barX, barY, barWidth, barHeight, color);

    bars.push({
      label: labels[i],
      value: data[i],
      percentage: (data[i] / maxValue) * 100,
      x: barX,
      y: barY,
      width: barWidth,
      height: barHeight,
      color: color,
    });
  }

  return bars;
}

function generateLineChart(builder, data, labels, config) {
  const margin = config.margin;
  const chartX = margin.left;
  const chartY = margin.top;
  const chartWidth = config.width - margin.left - margin.right;
  const chartHeight = config.height - margin.top - margin.bottom;

  const maxValue = Math.max(...data, 1);

  // Axes
  const axisX = chartX;
  const axisY = chartY + chartHeight;

  addLine(
    builder,
    axisX,
    chartY,
    axisX,
    axisY,
    config.axisColor,
    config.axisWidth,
  );
  addLine(
    builder,
    axisX,
    axisY,
    axisX + chartWidth,
    axisY,
    config.axisColor,
    config.axisWidth,
  );

  // Points and lines
  const points = [];
  const xStep = chartWidth / Math.max(1, data.length - 1);

  for (let i = 0; i < data.length; i++) {
    const x = axisX + i * xStep;
    const y = axisY - (data[i] / maxValue) * chartHeight;
    points.push({ x, y, value: data[i], label: labels[i] });

    // Point
    if (config.showPoints) {
      const pointSize = config.pointSize;
      addRect(
        builder,
        x - pointSize / 2,
        y - pointSize / 2,
        pointSize,
        pointSize,
        config.lineColor || config.palette[0],
      );
    }
  }

  // Lines between points
  for (let i = 1; i < points.length; i++) {
    addLine(
      builder,
      points[i - 1].x,
      points[i - 1].y,
      points[i].x,
      points[i].y,
      config.lineColor || config.palette[0],
      config.lineWidth,
    );
  }

  return points;
}

function generateRadarChart(builder, data, labels, config) {
  const { plot } = config.layout;
  const centerX = plot.x + plot.width / 2;
  const centerY = plot.y + plot.height / 2;
  const maxRadius = Math.min(plot.width, plot.height) * 0.35;
  const maxValue = Math.max(...data, 1);

  const angles = [];
  const step = (Math.PI * 2) / data.length;

  for (let i = 0; i < data.length; i++) {
    angles.push(-Math.PI / 2 + i * step);
  }

  // Drawing axes
  for (let i = 0; i < data.length; i++) {
    const x = centerX + maxRadius * Math.cos(angles[i]);
    const y = centerY + maxRadius * Math.sin(angles[i]);
    addLine(
      builder,
      centerX,
      centerY,
      x,
      y,
      config.axisColor,
      config.axisWidth,
    );
  }

  // Drawing concentric rings
  const rings = [0.2, 0.4, 0.6, 0.8, 1.0];
  for (const ring of rings) {
    const radius = maxRadius * ring;
    // Circle approximation with rectangles
    for (let i = 0; i < 360; i += 10) {
      const rad = (i * Math.PI) / 180;
      const x = centerX + radius * Math.cos(rad);
      const y = centerY + radius * Math.sin(rad);
      const nextRad = ((i + 10) * Math.PI) / 180;
      const nextX = centerX + radius * Math.cos(nextRad);
      const nextY = centerY + radius * Math.sin(nextRad);
      addLine(builder, x, y, nextX, nextY, config.gridColor, config.gridWidth);
    }
  }

  // Drawing radar area
  const points = [];
  for (let i = 0; i < data.length; i++) {
    const radius = (data[i] / maxValue) * maxRadius;
    const x = centerX + radius * Math.cos(angles[i]);
    const y = centerY + radius * Math.sin(angles[i]);
    points.push({ x, y, value: data[i], label: labels[i] });
  }

  // Connecting lines
  for (let i = 0; i < points.length; i++) {
    const next = points[(i + 1) % points.length];
    addLine(
      builder,
      points[i].x,
      points[i].y,
      next.x,
      next.y,
      config.lineColor || config.palette[0],
      config.lineWidth,
    );
  }

  // Points
  if (config.showPoints) {
    for (const point of points) {
      addRect(
        builder,
        point.x - 3,
        point.y - 3,
        6,
        6,
        config.lineColor || config.palette[0],
      );
    }
  }

  return points;
}

// ============================================================
// LEGEND GENERATION
// ============================================================

function legendLayout(config) {
  const { width, height, labels, legendPosition, showLegend } = config;
  const bottom = legendPosition === "bottom";
  const left = legendPosition === "left";
  const columns = bottom ? Math.max(1, Math.floor((width - 32) / 180)) : 1;
  const rows = Math.ceil(labels.length / columns);
  const cellWidth = bottom ? (width - 32) / columns : Math.min(200, width * 0.45);
  const rowHeight = 24;
  const panelHeight = rows * rowHeight + 24;
  const dx = showLegend && !bottom ? cellWidth : 0;
  const dy = showLegend && bottom ? panelHeight : 0;
  if (showLegend && panelHeight > height - (bottom ? 200 : 0)) {
    throw new Error("Too many legend rows. Increase chart height or hide the legend.");
  }
  return {
    columns, cellWidth, rowHeight,
    x: left || bottom ? 16 : width - cellWidth + 8,
    y: bottom ? height - panelHeight + 12 : (height - rows * rowHeight) / 2,
    plot: { x: left ? dx : 0, y: 0, width: width - dx, height: height - dy },
  };
}

function generateLegend(builder, config) {
  if (!config.showLegend) return;
  const { StoryBuilder } = require("/storybuilder");
  const { GlyphAtts } = require("/glyphatts");
  const { FrameTextNodeDefinition } = require("/nodes");
  const layout = config.layout;
  const total = config.values.reduce((sum, n) => sum + n, 0);
  config.labels.forEach((label, i) => {
    const x = layout.x + (i % layout.columns) * layout.cellWidth;
    const y = layout.y + Math.floor(i / layout.columns) * layout.rowHeight;
    const value = config.values[i];
    const percent = total ? (100 * value / total).toFixed(1) + "%" : "—";
    const suffix = {
      percentage: percent, value: String(value), both: value + " · " + percent,
    }[config.showValues];
    const text = suffix ? label + " (" + suffix + ")" : label;
    const available = layout.cellWidth - 40;
    addRect(builder, x, y + 4, 12, 12, config.palette[i % config.palette.length]);
    const style = GlyphAtts.create();
    style.height = Math.min(14, Math.max(9, available / (text.length * 0.6)));
    style.brushFill = mkFill({ r: 35, g: 39, b: 45, alpha: 255 });
    const story = StoryBuilder.create();
    story.setGlyphAtts(style);
    story.addText(text);
    builder.addNode(FrameTextNodeDefinition.createFromStoryBuilder(
      new Rectangle(x + 20, y, available, layout.rowHeight), story,
    ));
  });
}

// ============================================================
// CSV IMPORT WITH FILE SELECTION DIALOG
// ============================================================

function importCSVFile() {
  const path = app.chooseFile();
  if (!path) return null;
  try {
    return File.readAll(String(path)).toString().replace(/^\uFEFF/, "");
  } catch (error) {
    if (!String(error).includes("PERMISSION_DENIED")) throw error;
    throw new Error("Affinity cannot read this CSV. Select a copy on your Desktop.");
  }
}

// ============================================================
// ADVANCED CSV PARSER
// ============================================================

function parseCSV(csvContent) {
  const lines = csvContent.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return null;

  // Detecting separator
  let separator = ",";
  if (lines[0].includes(";")) separator = ";";
  if (lines[0].includes("\t")) separator = "\t";

  const headers = lines[0]
    .split(separator)
    .map((h) => h.trim().replace(/^"|"$/g, ""));
  const data = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(separator);
    const row = {};
    for (let j = 0; j < headers.length; j++) {
      let value = values[j] ? values[j].trim().replace(/^"|"$/g, "") : "";
      // Converting to number if possible
      const numValue = parseFloat(value);
      row[headers[j]] = isNaN(numValue) ? value : numValue;
    }
    data.push(row);
  }

  return { headers, data };
}

// ============================================================
// ADVANCED SETTINGS INTERFACE
// ============================================================

function showAdvancedConfigDialog(csvData) {
  const dlg = Dialog.create("Chart Configuration - Chart Studio");
  dlg.initialWidth = 650;
  dlg.isResizable = true;

  const tabs = dlg.addColumn();

  // === Type Tab ===
  const typeGroup = tabs.addGroup("📊 Chart Type");
  const chartTypeCtrl = typeGroup.addComboBox("Chart Type", [
    CHART_TYPES.PIE.name,
    CHART_TYPES.DOUGHNUT.name,
    CHART_TYPES.BAR.name,
    CHART_TYPES.BAR_HORIZONTAL.name,
    CHART_TYPES.LINE.name,
    CHART_TYPES.RADAR.name,
  ]);
  chartTypeCtrl.selectedIndex = 0;

  // === Data Tab ===
  const dataGroup = tabs.addGroup("📁 CSV Columns");

  // Label column selection
  const labelOptions = csvData.headers;
  const labelCtrl = dataGroup.addComboBox("Labels Column", labelOptions);
  labelCtrl.selectedIndex = 0;

  // Value column selection
  const valueCtrl = dataGroup.addComboBox("Values Column", labelOptions);
  valueCtrl.selectedIndex = Math.min(1, labelOptions.length - 1);

  // === Colors Tab ===
  const colorGroup = tabs.addGroup("🎨 Color Palette");
  const paletteCtrl = colorGroup.addComboBox(
    "Palette",
    Object.keys(COLOR_PALETTES),
  );
  paletteCtrl.selectedIndex = 0;

  // Color order
  const reverseColorsCtrl = colorGroup.addCheckBox(
    "Reverse Color Order",
    false,
  );

  // Background color
  const bgColorCtrl = colorGroup.addCheckBox("White Background", true);

  // === Dimensions Tab ===
  const sizeGroup = tabs.addGroup("📐 Dimensions");
  const widthCtrl = sizeGroup.addUnitValueEditor(
    "Width (px)",
    UnitType.Number,
    UnitType.Number,
    800,
    400,
    2000,
  );
  const heightCtrl = sizeGroup.addUnitValueEditor(
    "Height (px)",
    UnitType.Number,
    UnitType.Number,
    600,
    400,
    2000,
  );

  // === Axes Tab (for bar/line) ===
  const options = dlg.addColumn();
  const axisGroup = options.addGroup("📏 Axes and Grid");
  const showGridCtrl = axisGroup.addCheckBox("Show Grid", true);
  const showAxisCtrl = axisGroup.addCheckBox("Show Axes", true);
  const axisColorCtrl = axisGroup.addComboBox("Axes Color", [
    "Gray",
    "Black",
    "Blue",
  ]);

  // === Legend Tab ===
  const legendGroup = options.addGroup("📌 Legend");
  const showLegendCtrl = legendGroup.addCheckBox("Show Legend", true);
  const legendPositionCtrl = legendGroup.addComboBox("Position", [
    "Right",
    "Left",
    "Bottom",
  ]);

  // Value format
  const valueFormatCtrl = legendGroup.addComboBox("Show Values", [
    "Percentage",
    "Value",
    "Both",
    "None",
  ]);

  // === Advanced Pie Tab ===
  const pieGroup = options.addGroup("🍩 Pie Options");
  const radiusCtrl = pieGroup.addUnitValueEditor(
    "Radius (%)",
    UnitType.Number,
    UnitType.Number,
    70,
    30,
    95,
  );
  const doughnutHoleCtrl = pieGroup.addUnitValueEditor(
    "Inner Hole (%)",
    UnitType.Number,
    UnitType.Number,
    40,
    0,
    80,
  );
  const startAngleCtrl = pieGroup.addUnitValueEditor(
    "Start Angle (°)",
    UnitType.Number,
    UnitType.Number,
    -90,
    -360,
    360,
  );

  // === Advanced Bars Tab ===
  const barGroup = options.addGroup("📊 Bar Options");
  const barWidthRatioCtrl = barGroup.addUnitValueEditor(
    "Bar Width (%)",
    UnitType.Number,
    UnitType.Number,
    70,
    30,
    90,
  );
  const showValuesOnBarsCtrl = barGroup.addCheckBox(
    "Show Values on Bars",
    false,
  );

  const result = dlg.runModal();
  if (result.value !== DialogResult.Ok.value) return null;

  // Data retrieval
  const labelColumn = labelOptions[labelCtrl.selectedIndex];
  const valueColumn = labelOptions[valueCtrl.selectedIndex];
  const labels = csvData.data.map((row) => String(row[labelColumn]));
  const values = csvData.data.map((row) => {
    const val = row[valueColumn];
    return typeof val === "number" ? val : parseFloat(val) || 0;
  });

  // Palette
  const paletteNames = Object.keys(COLOR_PALETTES);
  const selectedPalette =
    COLOR_PALETTES[paletteNames[paletteCtrl.selectedIndex]];
  let paletteColors = [...selectedPalette.colors];
  if (reverseColorsCtrl.value) paletteColors.reverse();

  // Chart type
  const chartTypeId =
    Object.values(CHART_TYPES)[chartTypeCtrl.selectedIndex].id;

  // Axes color
  const axisColors = {
    Gray: { r: 150, g: 150, b: 150, alpha: 255 },
    Black: { r: 30, g: 30, b: 30, alpha: 255 },
    Blue: { r: 18, g: 48, b: 136, alpha: 255 },
  };
  const axisColor = Object.values(axisColors)[axisColorCtrl.selectedIndex] || axisColors.Gray;

  // Legend position
  const legendPositions = { Right: "right", Left: "left", Bottom: "bottom" };

  // Value format
  const valueFormats = {
    Percentage: FORMAT_OPTIONS.PERCENTAGE,
    Value: FORMAT_OPTIONS.VALUE,
    Both: FORMAT_OPTIONS.BOTH,
    None: null,
  };

  const config = {
    chartType: chartTypeId,
    labels: labels,
    values: values,
    palette: paletteColors,
    width: Math.round(widthCtrl.value),
    height: Math.round(heightCtrl.value),
    backgroundColor: bgColorCtrl.value
      ? { r: 255, g: 255, b: 255, alpha: 255 }
      : null,
    showGrid: showGridCtrl.value,
    showAxes: showAxisCtrl.value,
    axisColor: axisColor,
    axisWidth: 1,
    gridColor: { r: 220, g: 220, b: 220, alpha: 255 },
    gridWidth: 0.5,
    showLegend: showLegendCtrl.value,
    legendPosition: Object.values(legendPositions)[legendPositionCtrl.selectedIndex] || "right",
    showValues: Object.values(valueFormats)[valueFormatCtrl.selectedIndex],
    radius: radiusCtrl.value,
    doughnutHole: doughnutHoleCtrl.value,
    startAngle: startAngleCtrl.value,
    barWidthRatio: barWidthRatioCtrl.value / 100,
    showValuesOnBars: showValuesOnBarsCtrl.value,
    showPoints: true,
    pointSize: 6,
    lineWidth: 2,
    lineColor: paletteColors[0],
  };
  config.layout = legendLayout(config);
  return config;
}

// ============================================================
// MAIN CHART GENERATION
// ============================================================

function generateChart(config) {
  const doc = Document.current;
  if (!doc) return false;

  const { plot } = config.layout;
  config.margin = {
    left: plot.x + 40, right: config.width - plot.x - plot.width + 40,
    top: 40, bottom: config.height - plot.height + 40,
  };
  const builder = AddChildNodesCommandBuilder.create();
  builder.setInsertionTarget(doc.currentSpread);

  // Background
  if (config.backgroundColor) {
    addRect(builder, 0, 0, config.width, config.height, config.backgroundColor);
  }

  // Generation according to type
  let chartItems = [];

  switch (config.chartType) {
    case CHART_TYPES.PIE.id:
    case CHART_TYPES.DOUGHNUT.id:
      chartItems = generatePieChart(
        builder,
        config.values,
        config.labels,
        config,
      );
      break;
    case CHART_TYPES.BAR.id:
      chartItems = generateBarChart(
        builder,
        config.values,
        config.labels,
        config,
      );
      break;
    case CHART_TYPES.BAR_HORIZONTAL.id:
      chartItems = generateHorizontalBarChart(
        builder,
        config.values,
        config.labels,
        config,
      );
      break;
    case CHART_TYPES.LINE.id:
      chartItems = generateLineChart(
        builder,
        config.values,
        config.labels,
        config,
      );
      break;
    case CHART_TYPES.RADAR.id:
      chartItems = generateRadarChart(
        builder,
        config.values,
        config.labels,
        config,
      );
      break;
  }

  generateLegend(builder, config);

  try {
    const cmd = builder.createCommand(true, NodeChildType.Main);
    doc.executeCommand(cmd);
    return true;
  } catch (e) {
    return false;
  }
}

// ============================================================
// MAIN FUNCTION
// ============================================================

function main() {
  try {
    // Step 1: Import CSV file
    const csvContent = importCSVFile();
    if (csvContent === null) return;

    // Step 2: Parse CSV
    const csvData = parseCSV(csvContent);
    if (!csvData || csvData.data.length === 0) {
      app.alert(
        "Invalid CSV format. Please ensure your file contains headers and data.",
      );
      return;
    }

    // Step 3: Configure chart
    const config = showAdvancedConfigDialog(csvData);
    if (!config) return;

    // Step 4: Create document
    const opts = NewDocumentOptions.createDefault();
    opts.units = UnitType.Pixel;
    opts.width = config.width;
    opts.height = config.height;
    opts.dpi = 300;
    opts.createArtboard = false;

    const doc = Document.create(opts);
    if (!doc) {
      app.alert("Error creating the document.");
      return;
    }

    // Step 5: Generate chart
    if (generateChart(config)) {
      const chartName =
        Object.values(CHART_TYPES).find((t) => t.id === config.chartType)
          ?.name || config.chartType;
      app.alert(
        "✓ Chart generated successfully!\n\n" +
          "Summary:\n" +
          "• Type: " +
          chartName +
          "\n" +
          "• Dimensions: " +
          config.width +
          " x " +
          config.height +
          " px\n" +
          "• Categories: " +
          config.labels.length +
          "\n" +
          "• Palette: " +
          (config.palette.length + " colors") +
          "\n\n" +
          (config.showLegend ? "Edit the legend labels with the Text tool." : "Legend hidden."),
      );
    } else {
      app.alert("Error generating the chart.");
    }
  } catch (e) {
    app.alert("Error: " + e.message);
  }
}

// Execution
main();

module.exports.main = main;
