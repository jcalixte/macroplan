# Macroplan — Design (QFD)

Need-driven design for the Macroplan app: a week-granular, learning-oriented view of committed Features rendered as an interactive web view from a source file. This document covers _what the system must do and what we build_; the vocabulary lives in [CONTEXT.md](CONTEXT.md) the original-estimate baseline decision in [ADR-0001](docs/adr/0001-original-estimate-as-baseline.md), and the nesting syntax in [ADR-0004](docs/adr/0004-nesting-by-parent-name.md). It is not a spec or a task list.

Strength weights used in matrices: **9** strong, **3** medium, **1** weak, blank none.

---

## House of Quality

```tikz
% =====================================================================
% QFD "House of Quality" preamble
% =====================================================================
% Usage:
%   \begin{document}
%   \begin{qfdhouse}
%     % WHATs at ({\qfdLeftEdge + 0.1}, {-\r + 0.5})
%     % Importance at ({-\qfdImpW/2}, {-\r + 0.5})
%     % HOWs rotated 90 at ({\c - 0.5}, 0.15)
%     % Relations in cells with [qfdrel/S], [qfdrel/M], [qfdrel/W]
%     % Roof correlations at (C-i-j)
%     % Perception markers at ({\qfdNH + (s+0.5)*\qfdCmpW/6}, {-\r + 0.5})
%     % Basement: target / difficulty / abs weight / rel weight, per HOW
%   \end{qfdhouse}
%   \end{document}
%
% NB: in node text, use $<$ / $>$ for less-than / greater-than under
% OT1 encoding; bare < and > render as Spanish ¡ ¿.
% =====================================================================

\usetikzlibrary{arrows.meta, positioning, shapes.geometric, shapes.misc, calc, fit, backgrounds}

% Toggles — flip before \begin{qfdhouse} to hide sections.
\newif\ifqfdshowroof          \qfdshowrooftrue
\newif\ifqfdshowbasement      \qfdshowbasementtrue
\newif\ifqfdshowcompetitive   \qfdshowcompetitivetrue
\newif\ifqfdshowlegend        \qfdshowlegendtrue
\newif\ifqfdshowimportance    \qfdshowimportancetrue
\newif\ifqfdshowcorrlegend    \qfdshowcorrlegendtrue
\newif\ifqfdshowevallegend    \qfdshowevallegendtrue
\newif\ifqfdshowtitle         \qfdshowtitletrue   % title block above the roof

% Dimensions — override before \begin{qfdhouse} to resize.
\def\qfdNW{5}           % number of WHATs (rows)
\def\qfdNH{5}           % number of HOWs (columns)
\def\qfdWhatW{4.0}      % width of WHATs column
\def\qfdImpW{0.9}       % width of importance column
\def\qfdCmpW{3}         % width of perception zone
\def\qfdHdrH{2.6}       % height of column-titles band
\def\qfdBasementN{4}    % number of basement rows

% Titles & labels — override before \begin{qfdhouse}.
\def\qfdWhatsTitle{Customer needs}
\def\qfdImpTitle{Imp.\ \%}
\def\qfdPerceptionTitle{Comparative evaluation}
\def\qfdPoorLabel{poor}
\def\qfdExcellentLabel{excellent}
\def\qfdAltOneLabel{Our product}    % highlighted in legend
\def\qfdAltTwoLabel{Competitor A}
\def\qfdAltThreeLabel{Competitor B}
\def\qfdRelTitle{Relation}
\def\qfdCorrTitle{Correlation}
\def\qfdEvalTitle{Evaluation}

% Title block above the roof — set both to name the house. Leave
% \qfdProjectTitle empty (default) to draw no title at all.
\def\qfdProjectTitle{}  % project / feature name (large, bold)
\def\qfdConcept{}       % concept in one sentence; \textbf{} the keywords

% Styles.
\tikzset{
  qfdthin/.style ={line width=0.35pt},
  qfdmed/.style  ={line width=0.7pt},
  qfdstrong/.style={circle, draw, fill=black,
                    minimum size=7pt, inner sep=0pt},
  qfdmod/.style  ={circle, draw,
                    minimum size=7pt, inner sep=0pt, line width=0.8pt},
  qfdweak/.style ={regular polygon, regular polygon sides=3, draw,
                    minimum size=8.5pt, inner sep=0pt, line width=0.7pt},
  qfdrel/.is choice,
  qfdrel/S/.style={qfdstrong},
  qfdrel/M/.style={qfdmod},
  qfdrel/W/.style={qfdweak},
  % Three perception-zone alternatives. Index 1 is emphasised.
  qfdalt1mk/.style={circle, draw, fill=black,
                    minimum size=6pt, inner sep=0pt, line width=1pt},
  qfdalt1ln/.style={line width=1.2pt},
  qfdalt2mk/.style={regular polygon, regular polygon sides=3, draw,
                    fill=black, minimum size=6pt, inner sep=0pt,
                    line width=0.7pt},
  qfdalt2ln/.style={line width=0.7pt, dashed},
  qfdalt3mk/.style={rectangle, draw, fill=black,
                    minimum size=5pt, inner sep=0pt, line width=0.7pt},
  qfdalt3ln/.style={line width=0.7pt, dotted},
}

% --- Grid lines for every zone. ---
\newcommand{\qfdDrawGrid}{%
  \foreach \c in {1,...,\qfdNHm} \draw[qfdthin] (\c, 0) -- (\c, -\qfdNW);
  \foreach \r in {1,...,\qfdNWm} \draw[qfdthin] (0, -\r) -- (\qfdNH, -\r);
  \foreach \r in {1,...,\qfdNWm}
    \draw[qfdthin] (\qfdLeftEdge, -\r) -- (0, -\r);
  \ifqfdshowroof
    \foreach \c in {1,...,\qfdNHm}
      \draw[qfdthin] (\c, 0) -- (\c, \qfdHdrH);
  \fi
  \ifqfdshowcompetitive
    \foreach \r in {1,...,\qfdNWm}
      \draw[qfdthin] (\qfdNH, -\r) -- (\qfdNH+\qfdCmpW, -\r);
  \fi
  \ifqfdshowbasement
    \foreach \r in {1,...,\qfdBasementN}
      \draw[qfdthin] (0, -\qfdNW-\r) -- (\qfdNH, -\qfdNW-\r);
    \foreach \c in {1,...,\qfdNHm}
      \draw[qfdthin] (\c, -\qfdNW) -- (\c, -\qfdNW-\qfdBasementN);
  \fi
}

% --- Roof: diagonal grid + named coordinates (C-i-j) for correlations. ---
\newcommand{\qfdDrawRoof}{%
  \ifqfdshowroof
    \foreach \k in {1,...,\qfdNHm} {%
      \pgfmathsetmacro{\rx}{(\k+\qfdNH)/2}
      \pgfmathsetmacro{\ry}{\qfdHdrH + (\qfdNH-\k)/2}
      \pgfmathsetmacro{\lx}{\k/2}
      \pgfmathsetmacro{\ly}{\qfdHdrH + \k/2}
      \draw[qfdthin] (\k, \qfdHdrH) -- (\rx, \ry);
      \draw[qfdthin] (\k, \qfdHdrH) -- (\lx, \ly);
    }%
    \draw[qfdmed] (0, \qfdHdrH)
       -- (\qfdNH/2, \qfdApexY) -- (\qfdNH, \qfdHdrH);
    \foreach \i in {1,...,\qfdNH}
      \foreach \k in {1,...,\qfdNH} {%
        \pgfmathtruncatemacro{\jj}{\i+\k}
        \ifnum\jj>\qfdNH\relax\else
          \pgfmathsetmacro{\xx}{\i + \k/2 - 0.5}
          \pgfmathsetmacro{\yy}{\qfdHdrH + \k/2}
          \coordinate (C-\i-\jj) at (\xx, \yy);
        \fi
      }%
  \fi
}

% --- Perception scale 0..5 + poor/excellent endpoints + zone title. ---
\newcommand{\qfdDrawScale}{%
  \ifqfdshowcompetitive
    \foreach \tk in {0,1,2,3,4,5} {%
      \pgfmathsetmacro{\tx}{\qfdNH + (\tk+0.5)*\qfdCmpW/6}
      \node[anchor=south, font=\scriptsize] at (\tx, 0.02) {\tk};
    }%
    \node[anchor=south, font=\scriptsize\bfseries, align=center]
         at ({\qfdNH + \qfdCmpW/2}, 0.7) {\qfdPerceptionTitle};
    \node[anchor=north, font=\scriptsize\itshape]
         at ({\qfdNH + 0.45}, -\qfdNW) {\qfdPoorLabel};
    \node[anchor=north, font=\scriptsize\itshape]
         at ({\qfdNH + \qfdCmpW - 0.45}, -\qfdNW) {\qfdExcellentLabel};
  \fi
}

% --- Importance title (left) and WHATs title (header band). ---
\newcommand{\qfdDrawZoneTitles}{%
  \ifqfdshowimportance
    \node[rotate=90, anchor=west, font=\footnotesize\bfseries]
         at ({-\qfdImpW/2}, 0.12) {\qfdImpTitle};
  \fi
  \node[font=\scriptsize\bfseries, align=center, text width=\qfdWhatW cm]
       at ({\qfdLeftEdge + \qfdWhatW/2},
           {\ifqfdshowroof \qfdHdrH/2 \else 0.6 \fi}) {\qfdWhatsTitle};
}

% --- Title + concept subtitle, centred above the roof apex. ---
\newcommand{\qfdDrawTitle}{%
  \ifqfdshowtitle
    \ifx\qfdProjectTitle\empty\else
      \pgfmathsetmacro{\qfdTitleX}{\qfdNH/2}
      \pgfmathsetmacro{\qfdTitleY}{\ifqfdshowroof \qfdApexY \else \qfdHdrH \fi + 0.9}
      \pgfmathsetmacro{\qfdSubW}{\qfdNH + 2}    % pre-computed (braces don't do arithmetic)
      \node[anchor=south, font=\large\bfseries, align=center]
           at (\qfdTitleX, \qfdTitleY) {\qfdProjectTitle};
      \ifx\qfdConcept\empty\else
        \node[anchor=north, font=\footnotesize\itshape, align=center,
              text width=\qfdSubW cm]
             at (\qfdTitleX, {\qfdTitleY - 0.1}) {\qfdConcept};
      \fi
    \fi
  \fi
}

% --- Outer frames around each zone. ---
\newcommand{\qfdDrawFrames}{%
  \begin{scope}[qfdmed]
    \draw (\qfdLeftEdge, 0) rectangle (\qfdNH, -\qfdNW);
    \ifqfdshowimportance \draw (-\qfdImpW, 0) -- (-\qfdImpW, -\qfdNW); \fi
    \draw (0, 0) -- (0, -\qfdNW);
    \ifqfdshowroof
      \draw (0, 0) rectangle (\qfdNH, \qfdHdrH); \fi
    \ifqfdshowbasement
      \draw (0, -\qfdNW) rectangle (\qfdNH, -\qfdNW-\qfdBasementN); \fi
    \ifqfdshowcompetitive
      \draw (\qfdNH, 0) rectangle (\qfdNH+\qfdCmpW, -\qfdNW); \fi
  \end{scope}
}

% --- Legend on the right (Relations / Correlations / Evaluation). ---
\newcommand{\qfdDrawLegend}{%
  \ifqfdshowlegend
    \pgfmathsetmacro{\qfdLegX}{%
      \qfdNH + \ifqfdshowcompetitive \qfdCmpW + 0.7 \else 0.7 \fi}
    \pgfmathsetmacro{\qfdLegBottom}{%
      -2.05
      \ifqfdshowroof    \ifqfdshowcorrlegend - 2.55 \fi \fi
      \ifqfdshowcompetitive \ifqfdshowevallegend - 2.20 \fi \fi}
    \pgfmathsetmacro{\qfdLegY}{\qfdHdrH - 0.4}
    \begin{scope}[shift={(\qfdLegX, \qfdLegY)}]
      \draw[qfdmed, rounded corners=2pt]
        (-0.15, 0.4) rectangle (4.5, \qfdLegBottom);
      % Relations
      \node[anchor=west, font=\footnotesize\bfseries] at (0, 0.1)
        {\qfdRelTitle};
      \draw[qfdthin] (0, -0.15) -- (4.35, -0.15);
      \node[qfdstrong] at (0.22, -0.5)  {};
        \node[anchor=west] at (0.5, -0.5)  {Strong (9)};
      \node[qfdmod]    at (0.22, -0.95) {};
        \node[anchor=west] at (0.5, -0.95) {Medium (3)};
      \node[qfdweak]   at (0.22, -1.4)  {};
        \node[anchor=west] at (0.5, -1.4)  {Weak (1)};
      % Correlations (roof)
      \ifqfdshowroof \ifqfdshowcorrlegend
        \node[anchor=west, font=\footnotesize\bfseries] at (0, -2.10)
          {\qfdCorrTitle};
        \draw[qfdthin] (0, -2.35) -- (4.35, -2.35);
        \node[anchor=west] at (0, -2.70) {{$+\!+$}\quad very positive};
        \node[anchor=west] at (0, -3.05) {{$+$\phantom{$+$}}\quad positive};
        \node[anchor=west] at (0, -3.40) {{$-$\phantom{$-$}}\quad negative};
        \node[anchor=west] at (0, -3.75) {{$-\!-$}\quad very negative};
      \fi \fi
      % Evaluation (3 alternatives)
      \ifqfdshowcompetitive \ifqfdshowevallegend
        \pgfmathsetmacro{\qfdEvalTop}{%
          -2.10 \ifqfdshowroof\ifqfdshowcorrlegend - 2.55 \fi\fi}
        \node[anchor=west, font=\footnotesize\bfseries]
          at (0, \qfdEvalTop) {\qfdEvalTitle};
        \pgfmathsetmacro{\qfdEvalSep}{\qfdEvalTop - 0.25}
        \draw[qfdthin] (0, \qfdEvalSep) -- (4.35, \qfdEvalSep);
        \pgfmathsetmacro{\qfdLegA}{\qfdEvalTop - 0.55}
        \draw[qfdalt1ln] (0.05, \qfdLegA) -- (0.45, \qfdLegA);
          \node[qfdalt1mk] at (0.25, \qfdLegA) {};
          \node[anchor=west, font=\bfseries] at (0.55, \qfdLegA)
            {\qfdAltOneLabel};
        \pgfmathsetmacro{\qfdLegB}{\qfdEvalTop - 0.95}
        \draw[qfdalt2ln] (0.05, \qfdLegB) -- (0.45, \qfdLegB);
          \node[qfdalt2mk] at (0.25, \qfdLegB) {};
          \node[anchor=west] at (0.55, \qfdLegB) {\qfdAltTwoLabel};
        \pgfmathsetmacro{\qfdLegC}{\qfdEvalTop - 1.35}
        \draw[qfdalt3ln] (0.05, \qfdLegC) -- (0.45, \qfdLegC);
          \node[qfdalt3mk] at (0.25, \qfdLegC) {};
          \node[anchor=west] at (0.55, \qfdLegC) {\qfdAltThreeLabel};
      \fi \fi
    \end{scope}
  \fi
}

% --- The environment users wrap their content in. ---
\newenvironment{qfdhouse}{%
  \begin{tikzpicture}[x=1cm, y=1cm, font=\scriptsize,
                      line cap=round, line join=round]
  \ifqfdshowimportance
    \pgfmathsetmacro{\qfdLeftEdge}{-\qfdWhatW-\qfdImpW}
  \else
    \pgfmathsetmacro{\qfdLeftEdge}{-\qfdWhatW}
  \fi
  \pgfmathsetmacro{\qfdApexY}{\qfdHdrH + \qfdNH/2}
  \pgfmathtruncatemacro{\qfdNHm}{\qfdNH - 1}
  \pgfmathtruncatemacro{\qfdNWm}{\qfdNW - 1}
  \qfdDrawGrid
  \qfdDrawRoof
  \qfdDrawScale
  \qfdDrawZoneTitles
  \qfdDrawTitle
}{%
  \qfdDrawFrames
  \qfdDrawLegend
  \end{tikzpicture}%
}
% --- Macroplan house: 7 WHATs, 12 HOWs, no competitor zone ---
\def\qfdNW{7}
\def\qfdNH{12}
\def\qfdWhatW{4.6}
\def\qfdHdrH{3.5}       % taller header band — long HOW labels (~24 chars)
\def\qfdWhatsTitle{Needs (WHATs)}
\def\qfdImpTitle{Weight}
\def\qfdProjectTitle{Macroplan}
\def\qfdConcept{A \textbf{week-granular} plan view that holds every
  \textbf{Feature} honest against its \textbf{Original Estimate}, groups them
  by \textbf{Area}, chains \textbf{child Features} whose slips carry through as
  \textbf{Forecasts}, and turns the slips into captured \textbf{Learnings}.}
\qfdshowcompetitivefalse

\begin{document}
\begin{qfdhouse}
  % WHATs + weights
  \pgfmathsetmacro{\qfdWhatTextW}{\qfdWhatW - 0.2}
  \foreach \r/\t in {%
    1/{N1 Honest record vs Original Estimate},
    2/{N2 Capture Learnings},
    3/{N4 Fast authoring},
    4/{N3 Milestone risk visible},
    5/{N7 Break a Feature into a chain},
    6/{N6 Areas keep disciplines distinct},
    7/{N5 Shareable view}}
    \node[anchor=west, font=\scriptsize,
          text width=\qfdWhatTextW cm, align=left]
      at ({\qfdLeftEdge + 0.1}, {-\r + 0.5}) {\t};
  \foreach \r/\imp in {1/10, 2/8, 3/8, 4/7, 5/7, 6/6, 7/6}
    \node[font=\scriptsize] at ({-\qfdImpW/2}, {-\r + 0.5}) {\imp};

  % HOWs (rotated)
  \foreach \c/\t in {%
    1/{F1 Legible render},
    2/{F2 Classify on-time/late},
    3/{F3 Instant edit-to-view},
    4/{F4 Local CRUD},
    5/{F5 Easy Learning},
    6/{F6 Milestone render},
    7/{F7 Image export},
    8/{F8 Area banding},
    9/{F9 Derive parents},
    10/{F10 Carry Forecasts},
    11/{F11 Fold parents},
    12/{F12 Nesting errors}}
    \node[rotate=90, anchor=west, font=\scriptsize]
      at ({\c - 0.5}, 0.15) {\t};

  % Relations
  \node[qfdrel/S] at ({1 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/S] at ({2 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/W] at ({3 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/W] at ({4 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/W] at ({6 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/W] at ({8 - 0.5}, {-1 + 0.5}) {};

  \node[qfdrel/M] at ({1 - 0.5}, {-2 + 0.5}) {};
  \node[qfdrel/S] at ({5 - 0.5}, {-2 + 0.5}) {};

  \node[qfdrel/W] at ({1 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/S] at ({3 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/S] at ({4 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/M] at ({5 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/W] at ({6 - 0.5}, {-3 + 0.5}) {};

  \node[qfdrel/M] at ({1 - 0.5}, {-4 + 0.5}) {};
  \node[qfdrel/M] at ({2 - 0.5}, {-4 + 0.5}) {};
  \node[qfdrel/S] at ({6 - 0.5}, {-4 + 0.5}) {};

  % N1 / N2 / N4 / N3 on the nesting functions
  \node[qfdrel/M] at ({9 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/M] at ({10 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/W] at ({11 - 0.5}, {-1 + 0.5}) {};
  \node[qfdrel/W] at ({9 - 0.5}, {-2 + 0.5}) {};
  \node[qfdrel/M] at ({10 - 0.5}, {-2 + 0.5}) {};
  \node[qfdrel/M] at ({9 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/M] at ({10 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/W] at ({11 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/S] at ({12 - 0.5}, {-3 + 0.5}) {};
  \node[qfdrel/M] at ({9 - 0.5}, {-4 + 0.5}) {};
  \node[qfdrel/M] at ({10 - 0.5}, {-4 + 0.5}) {};
  \node[qfdrel/W] at ({12 - 0.5}, {-4 + 0.5}) {};

  % N7 Break a Feature into a chain
  \node[qfdrel/M] at ({1 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/M] at ({2 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/M] at ({4 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/W] at ({6 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/W] at ({7 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/S] at ({9 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/S] at ({10 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/S] at ({11 - 0.5}, {-5 + 0.5}) {};
  \node[qfdrel/M] at ({12 - 0.5}, {-5 + 0.5}) {};

  % N6 Areas
  \node[qfdrel/M] at ({1 - 0.5}, {-6 + 0.5}) {};
  \node[qfdrel/M] at ({4 - 0.5}, {-6 + 0.5}) {};
  \node[qfdrel/W] at ({7 - 0.5}, {-6 + 0.5}) {};
  \node[qfdrel/S] at ({8 - 0.5}, {-6 + 0.5}) {};
  \node[qfdrel/W] at ({11 - 0.5}, {-6 + 0.5}) {};

  % N5 Shareable view
  \node[qfdrel/M] at ({1 - 0.5}, {-7 + 0.5}) {};
  \node[qfdrel/S] at ({7 - 0.5}, {-7 + 0.5}) {};
  \node[qfdrel/M] at ({8 - 0.5}, {-7 + 0.5}) {};
  \node[qfdrel/W] at ({10 - 0.5}, {-7 + 0.5}) {};
  \node[qfdrel/M] at ({11 - 0.5}, {-7 + 0.5}) {};

  % Roof correlations
  \node[font=\scriptsize] at (C-1-2) {$+$};
  \node[font=\scriptsize] at (C-1-3) {$-$};
  \node[font=\scriptsize] at (C-3-4) {$+\!+$};
  \node[font=\scriptsize] at (C-2-4) {$+$};
  \node[font=\scriptsize] at (C-1-7) {$-$};
  \node[font=\scriptsize] at (C-1-8) {$-$};
  \node[font=\scriptsize] at (C-4-8) {$+$};
  \node[font=\scriptsize] at (C-6-8) {$-$};
  \node[font=\scriptsize] at (C-7-8) {$+$};
  \node[font=\scriptsize] at (C-9-10) {$+\!+$};
  \node[font=\scriptsize] at (C-2-9) {$+$};
  \node[font=\scriptsize] at (C-1-10) {$-$};
  \node[font=\scriptsize] at (C-4-10) {$+$};
  \node[font=\scriptsize] at (C-1-11) {$+$};
  \node[font=\scriptsize] at (C-6-11) {$-$};
  \node[font=\scriptsize] at (C-7-11) {$+$};
  \node[font=\scriptsize] at (C-8-11) {$-$};
  \node[font=\scriptsize] at (C-4-12) {$+$};

  % Basement: target / difficulty / abs / rel
  \foreach \c/\tgt/\diff/\abs/\rel in {%
    1/{state $\leq$1s}/4/200/14,
    2/{100\%}/2/132/10,
    3/{$\leq$1s}/2/82/6,
    4/{1 block}/2/121/9,
    5/{1 field}/1/96/7,
    6/{line@wk}/3/88/6,
    7/{1-click}/3/67/5,
    8/{0 rows}/3/82/6,
    9/{100\%}/4/146/11,
    10/{100\%}/4/168/12,
    11/{1-click}/3/105/8,
    12/{every rule}/2/100/7} {
    \node[font=\scriptsize] at ({\c - 0.5}, {-\qfdNW - 0.5}) {\tgt};
    \node[font=\scriptsize] at ({\c - 0.5}, {-\qfdNW - 1.5}) {\diff};
    \node[font=\scriptsize] at ({\c - 0.5}, {-\qfdNW - 2.5}) {\abs};
    \node[font=\scriptsize\bfseries] at ({\c - 0.5}, {-\qfdNW - 3.5}) {\rel};
  }
\end{qfdhouse}
\end{document}
```

Basement rows (top→bottom): **target · difficulty (1–5) · absolute weight · relative weight %**.

---

## 1. Needs — the WHATs

| ID  | Need                                                                                           | Weight | Source                                                                                                                                    |
| --- | ---------------------------------------------------------------------------------------------- | :----: | ----------------------------------------------------------------------------------------------------------------------------------------- |
| N1  | See at a glance where every Feature stands against its Original Estimate — the honest record   |   10   | brief + [CONTEXT.md](CONTEXT.md)                                                                                                          |
| N8  | Edit one Macroplan together with Colleagues at the same time, and never lose anyone's edit     |   9    | [ADR-0007](docs/adr/0007-shared-library-with-a-text-crdt.md) — shared Library only                                                        |
| N9  | Only the Colleagues of a shared Library can see its Macroplans                                 |   9    | [ADR-0007](docs/adr/0007-shared-library-with-a-text-crdt.md) — shared Library only                                                        |
| N10 | A private Library needs no sign-in and sends nothing out of the browser                        |   8    | [ADR-0002](docs/adr/0002-local-first-no-backend.md) + [ADR-0007](docs/adr/0007-shared-library-with-a-text-crdt.md) — private Library only |
| N2  | Turn estimation misses into captured Learnings for next time                                   |   8    | brief + [CONTEXT.md](CONTEXT.md)                                                                                                          |
| N4  | Author & update the whole plan fast during a weekly review                                     |   8    | brief                                                                                                                                     |
| N3  | Know whether external Milestones are at risk                                                   |   7    | brief + [CONTEXT.md](CONTEXT.md)                                                                                                          |
| N7  | Break a Feature into a chain of dependent pieces and see how each piece's slip moves the whole |   7    | [CONTEXT.md](CONTEXT.md) (Feature, Duration, Forecast) + [ADR-0004](docs/adr/0004-nesting-by-parent-name.md)                              |
| N6  | Read a plan that spans several disciplines without losing which one owns each Feature          |   6    | brief + [ADR-0003](docs/adr/0003-area-is-a-container-not-a-tag.md)                                                                        |
| N5  | Hand stakeholders a shareable read-only view of the whole plan or of one Area                  |   6    | brief + Area export (this session)                                                                                                        |

## 2. Functions — the HOWs

| ID               | Function                                                                                       | Dir | Target (now)                                                                                                                                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------- | :-: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Read**         |                                                                                                |     |                                                                                                                                                                                                                                                      |
| F1               | Render the plan legibly — bars, symbols, status colors, now-line, hover comments               |  →  | reader IDs any Feature's state (on-time/late/overdue/slip-count) in ≤1s; Feature name + week axis never lost even when the plan exceeds the viewport                                                                                                 |
| F6               | Render a Milestone and flag its unmet required Features                                        |  →  | vertical line at the correct Week; unmet required Features identifiable                                                                                                                                                                              |
| F8               | Group Features into Area bands without displacing the timeline                                 |  →  | zero added rows; ≤2rem horizontal cost (under one `--wk` column); Area label adjacent to every row of its band; Now line and Milestone lines unbroken                                                                                                |
| F11              | Fold and unfold a parent row                                                                   |  ↓  | one click; collapsed by default; state survives a reload per plan; zero bytes in the `.toml`; Area gutter, Now line and Milestone lines stay aligned at every fold state                                                                             |
| **Derive**       |                                                                                                |     |                                                                                                                                                                                                                                                      |
| F2               | Classify each Delivery on-time/late against the Original Estimate                              |  →  | 100% correct per ADR-0001; markers land on the right Week                                                                                                                                                                                            |
| F9               | Derive a parent Feature from its children — start, Original Estimate, Delivery, on-time/late   |  →  | 100% correct at any depth per ADR-0001; a parent never shows a `△`; no date authored on a parent                                                                                                                                                     |
| F10              | Carry each child's slip (or early Delivery) along the chain and up to its parent as a Forecast |  →  | 100% correct in both directions; drawn only when it differs from the latest estimate; never drawn as a solid `△`                                                                                                                                     |
| **Author**       |                                                                                                |     |                                                                                                                                                                                                                                                      |
| F3               | Reflect a source edit in the rendered view                                                     |  ↓  | ≤1s (live reload while authoring)                                                                                                                                                                                                                    |
| F4               | Add / edit / remove a Feature with a single local edit                                         |  ↓  | one contiguous block per op; no ripple edits — Weeks auto-layout, Milestones reference Features by name                                                                                                                                              |
| F5               | Make it easy to attach an optional Learning to a delivered Feature                             |  ↓  | one optional field; rendered in the trailing column when present, blank otherwise                                                                                                                                                                    |
| F12              | Reject malformed nesting with a message that names the fix                                     |  →  | every nesting rule (dangling or cyclic `parent`, misplaced `start`, date keys on a parent or child, `reestimates` or `area` on a child, `weeks` < 1, non-increasing `reestimate_weeks`, declared version 1 with `parent`) has its own targeted error |
| **Share**        |                                                                                                |     |                                                                                                                                                                                                                                                      |
| F7               | Export the rendered plan as a shareable image (clipboard + download)                           |  →  | one click → PNG on clipboard and/or downloaded; fully client-side, no backend                                                                                                                                                                        |
| F23              | Export one Area as an image                                                                    |  →  | one command → PNG with only that Area's rows, its own Week span and its Milestones, titled _Plan · Area_; client-side like F7                                                                                                                        |
| F25              | Show only chosen Areas                                                                         |  →  | ≥1 Areas → only their rows, Weeks and Milestones; kept in the URL (`?area=`); exports unaffected                                                                                                                                                     |
| **Collaborate**  |                                                                                                |     |                                                                                                                                                                                                                                                      |
| F13              | Merge concurrent edits to one Macroplan's source                                               |  →  | 0 characters lost; every open copy converges to the same text ≤1 s after the last edit; 0 acknowledged edits lost on a server restart                                                                                                                |
| F14              | Show a Colleague's edit to everyone with that Macroplan open                                   |  ↓  | keystroke → render elsewhere ≤500 ms p95 on office Wi-Fi                                                                                                                                                                                             |
| F15              | Keep each Colleague's caret where it was under someone else's edit                             |  →  | caret stays on the same character; 0 jumps to the end or start                                                                                                                                                                                       |
| F16              | Freeze editing while disconnected and resume on reconnect                                      |  →  | read-only shown ≤2 s after the drop; 0 keystrokes accepted offline; resync with no action needed                                                                                                                                                     |
| F17              | Open a shared Macroplan from its address                                                       |  →  | `/<id>` opens it; an unknown id says so; switching plans updates the URL                                                                                                                                                                             |
| F18              | Restore an emptied or purged Macroplan                                                         |  ↓  | any plan, as it stood on any of the last 30 days, restored by the operator in ≤15 min                                                                                                                                                                |
| F24              | Show which Colleagues are in a Macroplan and which Feature each is editing                     |  →  | avatars appear or leave ≤2 s after a Colleague opens or closes the plan; a name chip on the row of the Feature (or Step) their caret is in; a warning when two Colleagues are in the same block                                                      |
| **Admit**        |                                                                                                |     |                                                                                                                                                                                                                                                      |
| F19              | Admit only verified addresses from the allowed domains                                         |  →  | every sign-in checked (signature, `aud`, `iss`, `exp`, `email_verified`, `hd`); 0 plan bytes served to an unsigned request, HTTP or WebSocket; re-verify at least every 7 days                                                                       |
| F20              | Let only a Macroplan's Creator archive or restore it                                           |  →  | the server refuses 100% of other attempts, not just the UI; archived plans purged after 30 days                                                                                                                                                      |
| F21              | Keep tutorial lessons out of a shared Library                                                  |  →  | 0 lesson bytes reach the server                                                                                                                                                                                                                      |
| **Stay private** |                                                                                                |     |                                                                                                                                                                                                                                                      |
| F22              | Keep the collaboration machinery out of a private Library                                      |  ↓  | 0 bytes of sync code downloaded; 0 requests beyond static assets; bundle size unchanged within 1 KB                                                                                                                                                  |

## 3. Cascade — Needs → Functions → How → Components

- **N1** See where every Feature stands vs. its Original Estimate — the honest record _W:10_
  - **F1** Render the plan legibly (incl. at scale) _Dir→ reader IDs a state ≤1s; name + axis never lost_
    - **How**: DOM rendering with CSS Grid (symbols are the visual vocabulary _inside_ cells; layout is real DOM) — chosen over a preformatted monospace text block, which can't pin a column on scroll. See T1.
      - **Component**: **C3 Grid renderer** — bars (`┣━`), markers (`◯△◉▲`), status colors, Now line, sticky name column + sticky week-header row, hover tooltips for status notes
- **N2** Turn estimation misses into captured Learnings _W:8_
  - **F5** Make it easy to attach an optional Learning to a delivered Feature _Dir↓ one optional field_
    - **How**: a single optional `learning` field on a Feature block; rendered in a persistent trailing column when present
      - **Component**: C3 (trailing Learning column), C1 (TOML field)
- **N4** Author & update the whole plan fast during a weekly review _W:8_
  - **F4** Add / edit / remove a Feature with a single local edit _Dir↓ one block per op, no ripple_
    - **How**: TOML `[[feature]]` / `[[milestone]]` blocks keyed by date literals; renderer derives Weeks & marker placement so edits never ripple. See T2.
      - **Component**: **C1 TOML source + parser** (smol-toml) → Plan model
  - **F3** Reflect a source edit in the view _Dir↓ ≤1s_
    - **How**: in-app split editor, re-parse on every keystroke (instant); autosave to localStorage. Chosen over Vite-HMR-on-file (needs a running toolchain) and load-file-only (slow loop). See T3.
      - **Component**: **C4 Split editor** (editor pane + Vue reactivity)
- **N3** Know whether external Milestones are at risk _W:7_
  - **F6** Render a Milestone and flag its unmet required Features _Dir→ correct Week; unmet identifiable_
    - **How**: `[[milestone]]` references Features by name; renderer draws a vertical line at the milestone Week and marks which required Features are undelivered
      - **Component**: C2 (membership + unmet computation), C3 (vertical line overlay)
- **N5** Hand stakeholders a shareable read-only view _W:5_
  - **F7** Export the rendered plan as a shareable image _Dir→ one click → PNG_
    - **How**: client-side DOM-to-PNG (html-to-image) → clipboard + download. Chosen over hosting a URL, which has no data unless the source is also shipped (local-first tool). See T1, T4.
      - **Component**: **C6 Image exporter**
  - **F23** Export one Area as an image _Dir→ one command → that Area only, its own Week span_
    - **How**: a pure `areaPlan(plan, area)` derives a smaller Plan — that Area's rows, Weeks narrowed to their span, the Milestones naming one of its Features, the Breaks inside the span, the Now line only when the current Week falls inside, titled _Plan · Area_ — and C6 renders it in an off-screen grid. Chosen over cropping the live grid with CSS. See T21.
      - **Component**: C2 (`areaPlan`), C6 (off-screen render), C3 unchanged
  - **F25** Show only chosen Areas _Dir→ ≥1 Areas → their rows and Weeks only; kept in the URL_
    - **How**: the live grid renders `areasPlan(plan, keys)`, the same cut as F23 (T21); the choice lives in `?area=` so a filtered view is a link. Whole-plan exports render the full Plan off-screen while a filter is on.
      - **Component**: C2 (`areasPlan`), C6 (whole plan off-screen while filtered), C3 unchanged
- **N6** Read a plan that spans several disciplines without losing which one owns each Feature _W:6_
  - **F8** Group Features into Area bands without displacing the timeline _Dir→ zero added rows; ≤2rem; lines unbroken_
    - **How**: a left gutter cell per band, spanning its Features (`grid-row: span N`), label rotated 90° — chosen over a full-width band header row, which adds a row per Area and breaks the Now / Milestone lines. See T7.
      - **Component**: C3 (gutter column, sticky alongside the name column)
    - **How**: banding derived in the pure model — `buildPlan` stable-sorts rows by first appearance of Area (ungrouped first) and emits `bands: {area?, start, span}[]` alongside the flat `rows`. Chosen over grouping in the renderer (logic in the least testable component) and over nesting rows inside bands (the index-addressed render matrix would flatten them again).
      - **Component**: C2 (band derivation), C1 (optional `area` key on `[[feature]]`)
    - **How**: a Feature carries at most one Area — a container, not a tag. See T6 / [ADR-0003](docs/adr/0003-area-is-a-container-not-a-tag.md).
- **N7** Break a Feature into a chain of dependent pieces and see how each piece's slip moves the whole _W:7_
  - **F9** Derive a parent Feature from its children _Dir→ 100% correct at any depth_
    - **How**: recursive Features — a child is a Feature, so Milestones, Areas and ADR-0001 apply unchanged at every depth. Chosen over a separate grouping concept (an "Initiative" above Features) and over a single flat level of "Steps". See T8.
    - **How**: a parent's dates are derived (start = earliest child's start, Original Estimate = latest child's, Delivery = once every child is delivered, in the week the last lands), and authoring one is a parse error, except `original` on a Feature: the promise it was committed to, kept as its Original Estimate while its Steps are the plan to meet it. Chosen over fully derived dates, which let a breakdown rewrite the promise. See T9 / [ADR-0008](docs/adr/0008-a-feature-keeps-its-promise-over-its-steps.md).
      - **Component**: C2 — `buildPlan` resolves `parent` links into a tree, derives bottom-up, and classifies the parent with the same ADR-0001 comparison as a leaf
    - **How**: children author a **Duration** (`weeks`), anchored per top-level tree on its first leaf; a later leaf may author its own `start` to unlink from its predecessor (parallel work, or a deliberate gap); the planned chain is computed once and never moves. Chosen over authoring every child's dates (lengthening one child means editing every later one). See T10.
      - **Component**: C1 — `parent`, `weeks`, `reestimate_weeks` keys; version 2
    - **How**: a flat `parent = "<name>"` key on an ordinary `[[feature]]` block; siblings chain in file order. See T12 / [ADR-0004](docs/adr/0004-nesting-by-parent-name.md).
  - **F10** Carry each child's slip along the chain and up to its parent as a Forecast _Dir→ 100% correct, both directions_
    - **How**: a second, real chain beside the planned one — a child's real start is the Week after its latest-delivered predecessor's Delivery (or after its predecessor's latest expected week while open), plus its latest Duration. Drawn as a dashed `△` with a dashed `┄` bar from the latest estimate when later, `◌` when earlier: the dashed outline marks arithmetic, the triangle says "slip" only when it is one. Chosen over drawing the cascade as an automatic solid `△` (would make arithmetic indistinguishable from a decision) and over no cascade (the dependency would hold only on paper). See T11.
      - **Component**: C2 (Forecast derivation; out-of-order flag), C3 (dashed `△`, `◌`, `┄`, out-of-order warning)
  - **F11** Fold and unfold a parent row _Dir↓ one click; collapsed by default_
    - **How**: `rows` stay a flat list in pre-order (parent, then its children, depth-first) carrying `depth`, `parent` and `childCount`; a pure `visibleRows(plan, expanded)` in C2 filters folded subtrees and recomputes band spans over what is shown. Chosen over hiding rows in CSS (the Area gutter's `grid-row: span N` would count hidden rows) and over a nested row tree in the renderer (the index-addressed render matrix would flatten it again — the same reason Areas stayed flat).
      - **Component**: C2 (`visibleRows`), C3 (`▸`/`▾` disclosure + child count in the name column, indentation by depth)
    - **How**: expanded state lives per plan in localStorage beside the Library, never in the `.toml`. Chosen over an authored `collapsed = true`. See T13.
      - **Component**: C5 (per-plan expanded set)
  - **F12** Reject malformed nesting with a message that names the fix _Dir→ every rule has its own error_
    - **How**: validation in the parser after the per-block schema — resolve `parent` names, detect cycles and self-reference, check which date/Duration keys a block may carry from its position in the tree; each message names the key to use instead (e.g. "a child Feature re-estimates its Duration — use `reestimate_weeks`").
      - **Component**: C1 (validation), C4 (completion offers `parent` with existing Feature names, `weeks`, `reestimate_weeks`)
- **F2** Classify each Delivery on-time/late vs the Original Estimate _Dir→ 100% correct per ADR-0001_ (serves N1)
  - **How**: pure derivation in the Plan model — compare Delivery Week to the Original Estimate Week; never to a Re-estimate
    - **Component**: **C2 Plan model** — derives contiguous Monday Weeks, classifies markers, computes Milestone membership

- **N8** Edit one Macroplan together with Colleagues at the same time, and never lose anyone's edit _W:9_ (shared Library only)
  - **F13** Merge concurrent edits to one Macroplan's source _Dir→ 0 characters lost; converge ≤1s_
    - **How**: a Yjs `Y.Text` holds the TOML source — ids, tombstones and state vectors as in [Zed's CRDT](https://zed.dev/blog/crdts), without writing our own. Chosen over a CRDT on the parsed model and over whole-file saves with a version check. See T15 / [ADR-0007](docs/adr/0007-shared-library-with-a-text-crdt.md).
  - **F15** Keep each Colleague's caret where it was under someone else's edit _Dir→ 0 jumps_
    - **How**: keep the `<textarea>`; a diff binding sends each emitted string to `Y.Text` as one delete + one insert (common prefix/suffix), applies remote changes to the textarea, and anchors caret and selection as `Y.RelativePosition` across them. `⌘Z`/`⇧⌘Z` go to a `Y.UndoManager` tracking local edits only. Chosen over CodeMirror 6 + `y-codemirror.next`. See T16.
      - **Component**: **C7 Shared source binding** (`useSharedSource`, lazy-loaded) beside C4
    - **How**: the server appends every incoming Yjs update to an `updates` table before relaying it — an edit counts as acknowledged once relayed, so a Colleague never sees text a restart takes back. When the last Colleague leaves a plan, or past 500 rows, it compacts them into one state blob plus the plan's current `.toml`, in one transaction. Chosen over debounced whole-doc writes and save-on-leave. See T18.
      - **Component**: **C8 Sync server** (Node + Hono + `node:sqlite`): WebSocket sync loop, update log, compaction
  - **F14** Show a Colleague's edit to everyone with that Macroplan open _Dir↓ ≤500 ms p95_
    - **How**: one WebSocket per open plan (`/ws/<id>`) running `y-protocols` sync — state vector, missing updates, then a stream both ways; the server relays each update to the plan's other sockets after appending it. The set of sockets on a plan is also what triggers compaction when it empties.
      - **Component**: C8, C7
  - **F16** Freeze editing while disconnected and resume on reconnect _Dir→ read-only ≤2 s; 0 offline keystrokes_
    - **How**: a closed socket makes the editor `readonly` under an _Offline — read-only_ banner; reconnect with backoff (1 s doubling to 30 s), the sync step resending what was typed before the drop. Close code 4401 means the session expired: the sign-in screen replaces the backoff. A heartbeat (ping every 2 s, one missed pong = offline) catches silent drops a WebSocket would only notice at a TCP timeout.
      A tab whose build differs from the server's is flushed, then closed with 4426 and asked to reload.
      - **Component**: C7
  - **F17** Open a shared Macroplan from its address _Dir→ `/<id>` opens it_
    - **How**: in a shared Library only, switching plans `replaceState`s `/<id>` (keeping `?view=`); on load the path picks the plan; an unknown or archived id opens the last plan with a toast saying so.
      - **Component**: C11, C10
  - **F18** Restore an emptied or purged Macroplan _Dir↓ any of the last 30 days, ≤15 min_
    - **How**: a daily timer copies each plan's compacted `.toml` into `snapshots`, keeping 30 days; archiving only marks a plan archived, purged after 30 days. Restoring is an operator procedure, not a UI.
      - **Component**: C8 (snapshot timer, Archive purge)
  - **F24** Show which Colleagues are in a Macroplan and which Feature each is editing _Dir→ ≤2 s; chip on the row_
    - **How**: Yjs awareness over the same socket — each Colleague shares their name and the `[[feature]]` / `[[step]]` block their caret line falls in; the header shows avatars, the grid a name chip on that row, and two Colleagues in one block get a warning, since that is where a merge can break the TOML. Relayed, never persisted. No carets drawn in the textarea. See T22.
      - **Component**: C7 (awareness client), C8 (relay), C3 (row chip, header avatars)

- **N9** Only the Colleagues of a shared Library can see its Macroplans _W:9_ (shared Library only)
  - **F19** Admit only verified addresses from the allowed domains _Dir→ every sign-in checked; 0 bytes unsigned; re-verify ≤7 days_
    - **How**: Google Sign-In; the server verifies the ID token (signature, `aud`, `iss`, `exp`, `email_verified`, `hd` against `SIGN_IN_DOMAINS`) and opens its own session — copied from burndown-chart's `server/auth.ts`, but with a **fixed 7-day expiry that never slides**. Every HTTP route and the WebSocket upgrade read the session; a socket is closed when the session it opened under expires. See T19.
      - **Component**: **C9 Colleague sessions** (in C8's server)

  - **F20** Let only a Macroplan's Creator archive or restore it _Dir→ 100% refused server-side_
    - **How**: the server records each plan's Creator (Google `sub`) and checks it on archive and restore; the existing act-then-Undo Archive carries over, with a shared Archive listing the Creator's own plans of the last 30 days. Fold state moves out of the plan into the Colleague's browser, keyed by plan id, so unfolding never reaches others.
      - **Component**: C8 (Creator check, purge), **C11 Shared Library store** (plan list, create, archive, restore over HTTP)

  - **F21** Keep tutorial lessons out of a shared Library _Dir→ 0 lesson bytes reach the server_
    - **How**: in a shared Library, the tutorial's lessons live in an in-tab list under a _Tutorial_ group in the switcher — never sent to C11, no `/<id>`, gone on reload.
      - **Component**: C11

- **N10** A private Library needs no sign-in and sends nothing out of the browser _W:8_ (private Library only)
  - **F22** Keep the collaboration machinery out of a private Library _Dir↓ 0 sync bytes; 0 extra requests; bundle +≤1 KB_
    - **How**: the server stamps `<meta name="macroplan-library" content="shared">` into `index.html` only when `GOOGLE_CLIENT_ID` is set; the app reads it on start and `import()`s the collaboration chunk only then (`VITE_LIBRARY=shared` stands in under `pnpm dev`). One image serves both. Chosen over two builds and over fetching `/api/config`. See T20.
      - **Component**: **C10 Library mode switch** (main bundle) + C8 (stamp at startup)

### Components

| ID  | Component                                                                                                                                                      | Realises                 | ADR                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ | ------------------ |
| C1  | TOML source + parser (smol-toml) → Plan model — incl. the optional `area` key, and `parent` / `weeks` / `reestimate_weeks` with nesting validation (version 2) | F4, F8, F12, feeds F2/F9 | ADR-0002, ADR-0004 |
| C2  | Plan model — Week derivation, on-time/late classification, Milestone membership, Area banding, parent derivation, Forecast chain, `visibleRows`                | F2, F6, F8, F9, F10, F11 | ADR-0001, ADR-0003 |
| C3  | Grid renderer (Vue + CSS Grid) — bars, symbols, colors, Now line, sticky panes, hover, Learning column, Area gutter, disclosure + indentation, `◌`/`┄`         | F1, F5, F6, F8, F10, F11 | —                  |
| C4  | Split editor — parse-on-keystroke, localStorage autosave, completion (incl. `parent` names)                                                                    | F3, F12                  | ADR-0002           |
| C5  | Plan library — named Macroplans in localStorage, switch/CRUD, Import/Export .toml, per-plan fold state                                                         | F11, scope, persistence  | ADR-0002           |
| C6  | Image exporter (html-to-image) — PNG to clipboard + download, whole plan or one Area (off-screen grid; whole plan off-screen while filtered)                   | F7, F23, F25             | —                  |
| C7  | Shared source binding — textarea ↔ `Y.Text` diff, caret anchoring by `RelativePosition`, local-only `UndoManager`, awareness (name + block); lazy-loaded       | F13, F15, F16, F24       | ADR-0007           |
| C8  | Sync server (Node + Hono + `node:sqlite`) — WebSocket sync loop, append-before-relay update log, compaction to state + `.toml`, daily snapshots, Archive purge | F13, F14, F18            | ADR-0007           |
| C9  | Colleague sessions — Google ID-token check against `SIGN_IN_DOMAINS`, fixed 7-day session cookie, sockets closed at expiry                                     | F19                      | ADR-0007           |
| C10 | Library mode switch — reads the stamped `<meta>`, lazy-imports the collaboration chunk only for a shared Library                                               | F22                      | ADR-0007           |
| C11 | Shared Library store — the Library's list, create, import, archive and restore against the server; per-Colleague fold state in the browser                     | F17, F20, F21            | ADR-0007           |

## 4. House — Needs × Functions

Cells: link strength (9 strong / 3 medium / 1 weak / blank none). Σ = `Σ(weight × strength)`.

|           | F1  | F2  | F3  | F4  | F5  | F6  | F7  | F8  | F9  | F10 | F11 | F12 |
| --------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| N1 (10)   |  9  |  9  |  1  |  1  |     |  1  |     |  1  |  3  |  3  |  1  |     |
| N2 (8)    |  3  |     |     |     |  9  |     |     |     |  1  |  3  |     |     |
| N4 (8)    |  1  |     |  9  |  9  |  3  |  1  |     |     |  3  |  3  |  1  |  9  |
| N3 (7)    |  3  |  3  |     |     |     |  9  |     |     |  3  |  3  |     |  1  |
| N7 (7)    |  3  |  3  |     |  3  |     |  1  |  1  |     |  9  |  9  |  9  |  3  |
| N6 (6)    |  3  |     |     |  3  |     |     |  1  |  9  |     |     |  1  |     |
| N5 (6)    |  3  |     |     |     |     |     |  9  |  3  |     |  1  |  3  |     |
| **Σ**     | 200 | 132 | 82  | 121 | 96  | 88  | 67  | 82  | 146 | 168 | 105 | 100 |
| **Rel %** | 14  | 10  |  6  |  9  |  7  |  6  |  5  |  6  | 11  | 12  |  8  |  7  |

**Top engineering priorities:** **F1 (render, 23%)** and **F2 (classify, 14%)** carry the most need-value — together they _are_ N1, the anchor need, so the grid renderer and the Plan-model classifier deserve the most care. **F5 (15%)** ranks third despite a single need because it is the _sole_ driver of N2 (weight 8) — under-investing in frictionless Learning capture silently abandons the learning need. The authoring pair **F3/F4** matter as a unit. **F8 (Area banding, 10%)** lands mid-table: it is the sole driver of N6 but reinforces nothing else strongly. Note where N6's weight actually went — **F1 rose 158→176** and **F4 82→100**, because grouping is _read_ through the renderer and _authored_ through the same local edit as every other field. The new need mostly reinforces functions we already had; F8 is the smaller half of serving it. **F7 (7%)** is genuinely a nice-to-have; keep it cheap. (Note: this importance lens differs from §7's risk lens, where F2 ranks first as the hard correctness gate.)

**After nesting (N7):** **F10 (Forecast, 12%)** jumps to second and **F9 (derive parents, 11%)** to third — above F2 — because they serve four needs each, not just N7: the knock-on slip is read as honesty (N1), learned from (N2), and seen early against a Milestone (N3), and Durations cut ripple edits (N4). Together F2, F9 and F10 are now the whole derivation layer, so C2 carries more of the product than ever. **F12 (nesting errors, 7%)** earns its place through N4: a flat `parent` key trades structural safety for references that can dangle (ADR-0004), and the error messages are the price. Every older function's share fell because the total grew, not because it matters less.

### 4b. Shared Library house — N5, N8–N10 × the Functions they touch

The new Needs barely touch F1–F12, so they get their own block on the diagonal instead of a 10 × 23 house; F3, F4 and F7 are the old Functions they strongly or moderately need. N5 was reweighted 5 → 6 above for the Area export.

|           | F3  | F4  | F7  | F13 | F14 | F15 | F16 | F17 | F18 | F19 | F20 | F21 | F22 | F23 | F24 |
| --------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| N8 (9)    |  3  |  3  |     |  9  |  9  |  9  |  3  |  3  |  3  |  1  |  1  |  1  |     |     |  3  |
| N9 (9)    |     |     |     |     |     |     |  3  |  1  |  1  |  9  |  3  |     |     |     |     |
| N10 (8)   |  1  |     |  3  |     |     |     |     |     |     |     |     |     |  9  |  3  |     |
| N5 (6)    |     |     |  9  |     |     |     |     |  3  |     |     |     |     |     |  9  |     |
| **Σ**     | 35  | 27  | 78  | 81  | 81  | 81  | 54  | 54  | 36  | 90  | 36  |  9  | 72  | 78  | 27  |
| **Rel %** |  4  |  3  |  9  | 10  | 10  | 10  |  6  |  6  |  4  | 11  |  4  |  1  |  9  |  9  |  3  |

**Priorities it derives:** **F19 sign-in (11%)** leads — it alone carries N9, and a leak is not partly acceptable — so C9 is built and tested before any sync code serves a plan byte. **F13–F15 (10% each)** are one piece of work in C7 + C8, F15's caret the riskiest. **F23 (10%)** is cheap, high-value and independent of the shared Library, so it can ship to the private app first. **F21 (1%)** takes the simplest version that meets its target, and is first to cut: hide the tutorial in a shared Library until it lands.

## 5. Roof — Function × Function tradeoffs

`◎` strong reinforce · `○` mild reinforce · `×` mild conflict · `⊗` strong conflict.

|         | F1  | F2  | F3  | F4  | F5  | F6  | F7  | F8  | F9  | F10 | F11 | F12 |
| ------- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| **F1**  |  —  |  ○  |  ×  |     |     |     |  ×  |  ×  |     |  ×  |  ○  |     |
| **F2**  |     |  —  |     |  ○  |     |     |     |     |  ○  |     |     |     |
| **F3**  |     |     |  —  |  ◎  |     |     |     |     |     |     |     |     |
| **F4**  |     |     |     |  —  |     |     |     |  ○  |     |  ○  |     |  ○  |
| **F5**  |     |     |     |     |  —  |     |     |     |     |     |     |     |
| **F6**  |     |     |     |     |     |  —  |     |  ×  |     |     |  ×  |     |
| **F7**  |     |     |     |     |     |     |  —  |  ○  |     |     |  ○  |     |
| **F8**  |     |     |     |     |     |     |     |  —  |     |     |  ×  |     |
| **F9**  |     |     |     |     |     |     |     |     |  —  |  ◎  |     |     |
| **F10** |     |     |     |     |     |     |     |     |     |  —  |     |     |
| **F11** |     |     |     |     |     |     |     |     |     |     |  —  |     |
| **F12** |     |     |     |     |     |     |     |     |     |     |     |  —  |

**Conflicts that actually shape the design:**

- **F1 × F7 (×).** The richer F1's _hover-only_ content, the more an exported image (F7) loses. Mitigation: keep the status _color_ always-visible; only the note is hover-only. Owned by tension in §8.
- **F1 × F3 (×).** A heavier render (sticky panes, many cells) can slow the ≤1s reflect loop. Mitigation in §7: debounce / parse only changed blocks.
- **F3 ◎ F4.** Instant reflect + local ripple-free edits reinforce strongly — together they _are_ fast authoring (N4). Invest in them as a pair.
- **F1 × F8 (×).** The Area gutter spends horizontal room that the week columns want, and every rem left of the grid is a rem not showing the timeline. Mitigation: rotate the label so the gutter stays ≤2rem — under one week column — and make it sticky so it survives horizontal scroll rather than being re-read.
- **F6 × F8 (×).** The milestone overlay is positioned by absolute column math against `NAME_W`; inserting a gutter shifts that origin, and a stale constant misplaces milestone lines by exactly the gutter width — a wrong-week line, which is an F6 correctness failure, not a cosmetic one. Mitigation: one shared constant, and a test asserting a milestone line lands on its week in a plan _with_ Areas.
- **F4 ○ F8.** Filing is one key in the block you're already editing, and banding makes the right place to add a Feature obvious — grouping helps authoring rather than taxing it.
- **F7 ○ F8.** A grouped plan explains itself in a screenshot: the exported PNG gains the discipline labels for free, which is the cheapest win N5 has had.
- **F2 ○ F4.** TOML's explicit date literals feed reliable classification — structured source _helps_ correctness (this is why the earlier "terse-vs-robust" tension dissolved once we chose TOML over a DSL).
- **F9 ◎ F10.** A parent's Forecast _is_ its last child's Forecast — the cascade reaches the parent through the same bottom-up derivation. Build and test them as one pass over the tree, not two.
- **F2 ○ F9.** A parent is classified with exactly the ADR-0001 comparison a leaf uses, against its derived Original Estimate — no second rule to get wrong.
- **F1 × F10.** `◌` and `┄` are two more marks on a row that already carries up to five kinds. Mitigation: draw `◌` only when the Forecast differs from the latest estimate, and draw it muted, so a chain on plan looks exactly as it does today.
- **F1 ○ F11.** Folding is legibility at scale: a collapsed plan shows one row per top-level Feature. The cost — a collapsed parent hides its children's Status — is a tension in §8, not a conflict we resolve here.
- **F8 × F11.** The Area gutter spans `N` rows; folding changes `N`. A gutter computed from all rows misaligns every band below a folded parent. Mitigation: band spans come from `visibleRows`, never from `plan.rows`, with a test that folds a parent inside a multi-Area plan.
- **F6 × F11.** A Milestone can require a child that is folded out of sight. The flag still counts and names it (the unmet list lives in the flag's title, not on the row), so correctness holds; finding the row costs a click. Watched as a tension in §8.
- **F4 ○ F10, F4 ○ F12.** Durations mean lengthening one child is one edit, not one per later sibling; targeted errors turn the flat key's new failure modes back into one-edit fixes.
- **F7 ○ F11.** Folding before export gives a stakeholder a summarised picture for free — what you see is what exports.

### 5b. Shared Library roof — F3, F7, F13–F23

Only the non-blank pairs.

| Pair                                  |  ·  | Why                                                                                                        | Resolution                                                                                                                  |
| ------------------------------------- | :-: | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| F15 caret × F3 live reload            |  ×  | each remote keystroke rewrites the textarea, re-highlights and re-parses: one reparse per remote character | remote updates batched once per animation frame — one textarea write, one reparse; F3's ≤1 s leaves room                    |
| F19 sign-in × F14 live edits          |  ×  | a fixed 7-day expiry can close the socket (4401) mid-review and freeze the editor                          | the `Y.Doc` stays in memory, so signing in again reconnects and resyncs with nothing lost; a banner warns 1 h before expiry |
| F19 sign-in × F17 addresses           |  ×  | a signed-out Colleague opening a `/<id>` link must land on that plan                                       | the path survives sign-in: Google Sign-In is a popup, the page never navigates                                              |
| F16 read-only × F13 merge             |  ×  | the CRDT's offline merging is given up on purpose                                                          | accepted — T17                                                                                                              |
| F22 stay private × F13, F14, F15      |  ×  | all collaboration code must sit behind one lazy boundary                                                   | accepted — T20                                                                                                              |
| F13 append-before-relay × F14 latency |  ×  | a synchronous SQLite write sits in the relay path                                                          | accepted — tens of µs against a 500 ms target                                                                               |
| F13 merge ○ F18 restore               |  ○  | compaction already produces the `.toml` snapshots copy                                                     |                                                                                                                             |
| F7 ◎ F23                              |  ◎  | one render pipeline; F23 is F7 on a smaller Plan                                                           |                                                                                                                             |
| F17 ○ F7, F23                         |  ○  | an image plus a link to the live plan                                                                      |                                                                                                                             |
| F24 presence ○ F13 merge              |  ○  | the same-block warning keeps Colleagues out of each other's block, where merges break TOML                 |                                                                                                                             |

**Not a conflict:** F20 (only the Creator archives) beside F13 (anyone can empty the text) looks opposed; F18's daily snapshots are what actually protect the content.

## 6. Function → Component map

Strength of each Component in realising each Function (9/3/1/blank). Component list and ADR anchors are in §3.

|         | C1  | C2  | C3  | C4  | C5  | C6  |
| ------- | :-: | :-: | :-: | :-: | :-: | :-: |
| **F1**  |     |  3  |  9  |     |     |     |
| **F2**  |  3  |  9  |     |     |     |     |
| **F3**  |  3  |     |     |  9  |     |     |
| **F4**  |  9  |     |     |  3  |     |     |
| **F5**  |  3  |     |  9  |     |     |     |
| **F6**  |     |  9  |  3  |     |     |     |
| **F7**  |     |     |  3  |     |     |  9  |
| **F8**  |  3  |  9  |  9  |  1  |     |     |
| **F9**  |  3  |  9  |     |     |     |     |
| **F10** |     |  9  |  3  |     |     |     |
| **F11** |     |  3  |  9  |     |  3  |     |
| **F12** |  9  |     |     |  3  |     |     |

**C3 (Grid renderer)** and **C2 (Plan model)** anchor four functions each once F8 lands — they're the load-bearing components and the most important to get right and test hard. F8 is the first function to lean on _both_ at full strength, which is why its two halves are kept apart: derivation (stable sort, band spans) in C2 where it is unit-testable, and nothing but placement in C3. Nesting repeats the pattern: F9 and F10 live entirely in C2 (pure, tree-in, rows-out), F11 splits into `visibleRows` in C2 and the disclosure in C3, and F12 lands in C1 — the renderer gains marks and a toggle, never a rule.

### 6b. Shared Library map — F3, F4, F7, F13–F24 → components

Function Σ from §4b, carried down: a component's score is Σ(function Σ × strength).

|           | C1  | C2  | C3  | C4  |  C6  |  C7  |  C8  | C9  | C10 | C11 |
| --------- | :-: | :-: | :-: | :-: | :--: | :--: | :--: | :-: | :-: | :-: |
| **F3**    |     |     |     |  9  |      |  3   |      |     |     |     |
| **F4**    |  9  |     |     |     |      |      |      |     |     |     |
| **F7**    |     |     |     |     |  9   |      |      |     |     |     |
| **F13**   |     |     |     |     |      |  9   |  9   |     |     |     |
| **F14**   |     |     |     |     |      |  3   |  9   |     |     |     |
| **F15**   |     |     |     |  1  |      |  9   |      |     |     |     |
| **F16**   |     |     |     |     |      |  9   |  3   |     |     |     |
| **F17**   |     |     |     |     |      |      |      |     |  1  |  9  |
| **F18**   |     |     |     |     |      |      |  9   |     |     |     |
| **F19**   |     |     |     |     |      |      |  3   |  9  |     |     |
| **F20**   |     |     |     |     |      |      |  9   |     |     |  3  |
| **F21**   |     |     |     |     |      |      |      |     |     |  9  |
| **F22**   |     |     |     |     |      |      |  3   |     |  9  |     |
| **F23**   |     |  9  |     |     |  9   |      |      |     |     |     |
| **F24**   |     |     |  3  |     |      |  9   |  3   |     |     |     |
| **Σ**     | 243 | 702 | 81  | 396 | 1404 | 2535 | 2835 | 810 | 702 | 675 |
| **Rel %** |  2  |  7  |  1  |  4  |  14  |  24  |  27  |  8  |  7  |  7  |

**C8 Sync server (27%)** and **C7 Shared source binding (24%)** carry half the new value, so they get the most tests. **C9 Colleague sessions** scores only 8% here yet is rank 1 in §7b: importance and risk are different lenses, and a small component guarding a binary Need still goes first. **C6 (14%)** shows the Area export concentrates in the exporter, with `areaPlan` in C2 as its tested core.

## 7. Critical performance budget

| Rank | Function | Target                                                                | Watched on                                                                                                                    | If we miss it                                                                                                                                                                           |
| ---- | -------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | F2       | 100% correct on-time/late vs Original Estimate                        | unit tests over sample plans (incl. multi-slip, deliver-early, overdue)                                                       | classification is the product — block release; it's pure logic, so a failing test is a hard stop                                                                                        |
| 2    | F10      | Forecast 100% correct, both directions                                | unit tests: late, early, out-of-order delivery, open predecessor, nested parent mid-chain, re-estimated Duration after a slip | the cascade is pure — block release on a failing case; if it reads as noise in review, stop drawing `◌`/`┄` while keeping the derivation (the parent bar still ends at real Deliveries) |
| 3    | F9       | parent start / Original Estimate / Delivery 100% correct at any depth | unit tests over 1-, 2- and 3-level trees, incl. a parent required by a Milestone                                              | block release; pure logic                                                                                                                                                               |
| 4    | F1       | reader IDs a state ≤1s; legible past the viewport                     | manual review on a 30-feature / 26-week sample; check sticky panes                                                            | drop hover-only data into always-visible cells; simplify symbol styling                                                                                                                 |
| 5    | F3       | ≤1s edit→view                                                         | eyeball on keystroke with a large plan                                                                                        | debounce parse; parse only changed blocks                                                                                                                                               |
| 6    | F11      | one click; band spans and Milestone lines aligned at every fold state | render a multi-Area plan with a folded parent in a middle band; assert gutter spans and a milestone line's week               | ship always-expanded (no fold) with indentation only — nesting still reads, the summary row just can't collapse                                                                         |
| 7    | F12      | every nesting rule has a targeted error                               | one parse test per rule asserting the message names the key to use                                                            | fall back to the generic `blockWhere` error, which still names the block; sharpen messages as authors hit them                                                                          |
| 8    | F7       | one-click PNG, faithful to on-screen                                  | manual export of a real plan; diff against screen                                                                             | fall back to download-only if clipboard API is flaky; document "what you see is what exports"                                                                                           |
| 9    | F8       | zero added rows; ≤2rem gutter; lines unbroken                         | render a 3-Area sample incl. a single-Feature Area and an ungrouped band; assert a milestone line still lands on its week     | fall back to a horizontal label in a wider gutter; last resort, a band header row — accepting the added rows and the broken date lines                                                  |

### 7b. Shared Library budget

Ranked by risk, like §7.

| Rank | Function | Target                                    | Watched on                                                                                                                                                                | If we miss it                                                                                                                   |
| ---- | -------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| 1    | F19      | 0 plan bytes to an unsigned request       | Node tests on every route and the WebSocket upgrade with no session, an expired one, a wrong `hd`, `email_verified: false`, a wrong `aud` — all refused                   | block release; `GOOGLE_CLIENT_ID` stays unset on the Sezane app until green                                                     |
| 2    | F13      | 0 characters lost; converge; restart-safe | property test: 3 `Y.Doc`s through the C7 diff binding, random interleaved edits, identical text; server test: kill between append and relay, restart, the update is there | one editor at a time per plan — the first Colleague in edits, others read live: keeps "never lose", gives up "at the same time" |
| 3    | F15      | 0 caret jumps                             | happy-dom textarea tests: remote insert before / inside / after caret and selection; remote delete spanning the caret                                                     | plain offset shifting — cruder under deletes, never jumps to the end                                                            |
| 4    | F20      | 100% refused server-side                  | Node test: archive and restore by a non-Creator → 403                                                                                                                     | block release                                                                                                                   |
| 5    | F22      | 0 sync bytes; bundle +≤1 KB               | build test: the private entry chunk holds no `yjs`; size compared with `main`                                                                                             | two builds (T20's rejected option)                                                                                              |
| 6    | F16      | read-only ≤2 s after a drop               | client pings every 2 s, one missed pong = offline; test with a server that stops answering                                                                                | accept up to 10 s, with a stale-ness note                                                                                       |
| 7    | F14      | ≤500 ms p95                               | relay timing in a Node test; one manual two-laptop check on the deployed app                                                                                              | relay first, append right after — gives up a sliver of the restart clause                                                       |
| 8    | F23      | right rows, span, Milestones, Now line    | unit tests on `areaPlan`                                                                                                                                                  | same columns, other bands hidden (T21's rejected option)                                                                        |
| 9    | F18      | any of the last 30 days, ≤15 min          | rehearse the restore once on the deployed app; write the procedure down                                                                                                   | Coolify volume backups as a second net                                                                                          |
| 10   | F24      | avatars ≤2 s; chip on the right row       | two awareness instances in a test: join, move the caret across blocks, leave; a caret line maps to its enclosing block                                                    | header avatars only, no row chip                                                                                                |

## 8. Tradeoffs — Got / Paid / ADR

| ID  | Tradeoff                                                                          | Got                                                                                          | Paid                                                                                                      | ADR      |
| --- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------- |
| T1  | DOM/CSS Grid render over monospace text block                                     | sticky panes, real colors, hover, image export                                               | can't paste the plan as plain text; more layout code                                                      | —        |
| T2  | TOML over a bespoke terse DSL (and over YAML)                                     | robustness, native date literals, no parser to maintain, forgiving for a non-expert          | verbose per Feature; source doesn't _look like_ the plan                                                  | ADR-0002 |
| T3  | In-app split editor over Vite-HMR-on-file                                         | instant loop, no toolchain for readers, works from static build                              | plan isn't a plain repo file by default (mitigated by Import/Export)                                      | ADR-0002 |
| T4  | Image export over hosted URL                                                      | no data-hosting problem, paste into Slack/decks                                              | snapshot loses hover content (status notes)                                                               | —        |
| T5  | In-app plan library over single-document                                          | switch plans without file juggling                                                           | list/CRUD UI, naming, localStorage to manage                                                              | ADR-0002 |
| T6  | Area as a container over many-to-many tags                                        | clean row bands, one honest row per Feature, no badge scheme                                 | a Feature can't sit in two Areas; filing is sometimes an arbitrary call                                   | ADR-0003 |
| T7  | Left gutter with row-span over a band header row                                  | zero added rows, label beside every row, Now/Milestone lines stay unbroken                   | ~2rem of width; rotated text; degrades for a single-Feature Area                                          | —        |
| T8  | Recursive Features over a separate parent concept or one level of Steps           | one concept; Milestones, Areas, Status, Learning and ADR-0001 apply unchanged at any depth   | every derivation and render rule needs a recursive form; no depth cap, so a tree can outgrow the grid     | —        |
| T9  | An authored Feature promise over dates derived only from its Steps                | the promise survives a breakdown; the gap between promise and plan is shown as a slip        | two sources of truth that can disagree; derived dates when the promise is omitted                         | ADR-0008 |
| T10 | Durations for children over dates                                                 | lengthening one child is one edit; each child's baseline computed once and frozen            | two authoring shapes in one file (top-level leaves use dates, children use weeks)                         | —        |
| T11 | Forecast as its own computed marker over an automatic `△`                         | solid `△` keeps meaning "a slip was recorded"; arithmetic and decisions stay apart           | new marks (dashed `△`, `◌`, `┄`) to learn                                                                 | —        |
| T12 | Flat `parent` key over nested tables or a `children` list                         | every block stays `[[feature]]`; editor, completion and schema unchanged                     | references can dangle or cycle; file order now also orders the chain                                      | ADR-0004 |
| T13 | Fold state in the Library over an authored `collapsed` key                        | the portable file stays free of view preferences                                             | each reader folds separately; an exported PNG depends on local fold state                                 | —        |
| T14 | Version 2 required only by nested plans                                           | v1-only tools keep reading every plan without children                                       | two versions in circulation; a declared `1` with `parent` must be rejected                                | —        |
| T15 | Yjs text CRDT on the TOML source over a model CRDT or versioned whole-file saves  | merges character by character; the text stays the source of truth; comments and layout kept  | a merge can leave invalid TOML until a Colleague fixes it; a server must load Yjs                         | ADR-0007 |
| T16 | Textarea + hand-written Yjs binding over CodeMirror 6 + `y-codemirror.next`       | no editor rewrite; private Library bundle untouched; completion and Shiki backdrop kept      | ~150 lines of binding to own and test; `⌘Z` is Yjs undo in a shared Library, native undo in a private one |          |
| T17 | Read-only while offline over offline editing with an IndexedDB cache              | no hours-old TOML merges; nothing cached on Colleagues' laptops                              | no editing on a train or in a dead-Wi-Fi room                                                             | ADR-0007 |
| T18 | Append each update before relaying it over debounced or on-leave whole-doc writes | a restart never takes back text a Colleague saw; the `.toml` is always one compaction away   | an `updates` table and a compaction step to own                                                           |          |
| T19 | Fixed 7-day session over burndown-chart's 30-day sliding one                      | someone who leaves Sezane loses access within a week, with no hand-kept list                 | about one Google click a week for every Colleague; auth is copied, not shared, with burndown-chart        |          |
| T20 | Mode stamped into `index.html` over two builds or an `/api/config` fetch          | one image; zero extra requests for a private Library; testable from the network log          | `index.html` is no longer a pure static file under Node; dev needs an env var stand-in                    |          |
| T21 | Derived Area Plan rendered off-screen over a CSS crop of the live grid            | the crop is unit-tested in the model; the grid keeps one job                                 | a second grid mounted for the length of an export                                                         |          |
| T22 | Who-is-in-which-Feature presence over live carets in the editor                   | the one fact a review needs; nothing drawn inside the textarea; feeds the same-block warning | no character-level view of where others type                                                              |          |

### Tensions being watched (unresolved by design)

- **Hover content vanishes in the exported image (F1↔F7).** For now we accept it: the colored status dot is always visible; only the _note_ is lost. **Trigger to revisit:** if shared snapshots regularly need the notes, add an "expand notes inline before export" toggle.
- **localStorage is a private Library's only live store (durability).** A shared Library lives on the server, with daily snapshots (F18). Accepted because Import/Export .toml is the durable, git-trackable backup. **Trigger to revisit:** first time a plan is lost, or when multi-device editing is needed → consider file-system-access API or a sync backend.
- **Parents fold; Areas still don't.** F11 builds fold for parent Features with its state in localStorage beside the Library — the home this tension was waiting for — but Areas stay unfoldable, and so there is still no per-Area filter. **Trigger to revisit:** the first time an Area has to be presented on its own to a stakeholder → extend the same per-plan fold state to bands, and take the filter for free.
- **A collapsed parent hides its children's Status.** Status never rolls up (CONTEXT.md); the parent's Forecast is what surfaces a child's trouble, and only once it slips. An off-track child whose Forecast hasn't moved yet is invisible when folded. **Trigger to revisit:** a weekly review misses an off-track child behind a collapsed parent → consider a non-Status hint on the summary row (e.g. "1 child off-track" in the disclosure tooltip).
- **A Milestone can require a folded child.** The flag names it; the row is hidden. **Trigger to revisit:** authors report hunting for unmet rows → auto-expand the path to an unmet child when its Milestone flag is hovered or clicked.
- **No depth cap.** Recursion is unbounded; indentation eats the name column. **Trigger to revisit:** a real plan goes past three levels → measure the name column and decide between a cap and a compact indent.
- **Children may sit far from their parent in the file (ADR-0004).** Expected, not enforced. **Trigger to revisit:** a reordering mistake silently changes a chain → warn when a child's block is not after its previous sibling.
- **No multiplayer in a private Library.** Resolved for a shared Library by [ADR-0007](docs/adr/0007-shared-library-with-a-text-crdt.md): a Yjs text CRDT over the same TOML, behind Google sign-in. A private Library stays single-user and local-first per ADR-0002. **Trigger to revisit:** someone needs to co-edit a plan outside a shared deployment.

- **No live carets in a shared Library.** F24 shows who is in which Feature, not where they type. **Trigger to revisit:** Colleagues still collide inside a block despite the warning → draw remote carets on the Shiki backdrop.
- **A merge can leave invalid TOML.** It surfaces like a typo; F4's one-block edits and F24's same-block warning keep Colleagues apart. **Trigger to revisit:** more than one broken merge per review despite the warning → a soft lock on a block while someone is in it.
- **Sezane's data lives on apoena infrastructure.** A pilot, approved in writing. **Trigger to revisit:** Sezane's security review, a second team, or the end of the pilot → move the one image and one SQLite file to their infrastructure.
- **Theodo people need a `@sezane.com` account.** `SIGN_IN_DOMAINS=sezane.com` only. **Trigger to revisit:** someone on the mission is locked out → a per-address allowlist beside the domain, never all of `theodo.com`.
- **Restores are operator-only.** Rare, and a UI is more surface. **Trigger to revisit:** more than one restore request a month → a versions view over the daily snapshots.
- **A departed Creator's plans can't be archived in the app.** The operator can, and they stay editable. **Trigger to revisit:** orphaned plans clutter the Library → any Colleague may archive a plan whose Creator hasn't signed in for 90 days.
- **A Yjs doc only grows.** Tombstones are kept — the price of anchors and convergence (see [Zed's CRDT post](https://zed.dev/blog/crdts)); a plan's TOML is a few KB, so years of edits stay small. **Trigger to revisit:** a plan's state blob passes 1 MB → rebuild it from its `.toml` while nobody is connected.

## 9. Inconsistencies spotted and fixed

- **A proposed "keep names pinned while scrolling" function was a solution, not a function.** It named sticky panes (a How) and an outcome already in N1. Folded legibility-at-scale into F1's target; sticky panes became a How under F1. (It briefly held the id F8, now owned by Area banding — the discarded id was reused deliberately, not by accident.)
- **F5 over-specified coverage.** Originally "Learning on 100% of delivered rows"; corrected — a Learning is _optional_, the function is low-friction capture, not coverage.
- **F7 assumed hosting.** Originally "ship as a static hosted artifact"; a hosted URL has no data for a local-first file-based tool. Reframed to client-side image export, which actually serves N5 better.
- **F4 conflated terseness with ergonomics.** Originally "~1 feature = 1 line"; the real property for N4 is _local, ripple-free_ CRUD. Reframed; terseness target dropped (TOML is not 1-line and that's fine).
- **CONTEXT.md asserted the opposite of this feature.** It read "There is no grouping/workstream concept" — true when written, now deliberately reversed. Rewritten, with ADR-0003 recording why the reversal is a container rather than tags.
- **`track` was the obvious name and is unusable.** Status already owns `on-track` / `off-track`, so "off-track in the Payments track" would be the sentence. Recorded in CONTEXT.md's avoid list with the reason, so it doesn't get re-proposed.
- **"Emit version 2" had no emitter in the app.** The walk-through decided the app emits `macroplan_version = 2` only for nested plans, but the app never serializes TOML — Export returns the authored source verbatim. The rule binds external producers (the `macroplan` skill, the docs' examples); the app's job is only to accept absent / `1` / `2`, and reject a declared `1` that uses `parent`.
- **"Absent means current" vs. "`parent` needs an explicit 2".** The two rules contradicted each other; the second was dropped during the walk-through. A nested file with no version marker is a valid v2 file.
- **`docs/format.md` and `FORMAT_VERSION` said version 1.** Moved to version 2 together with the nesting parser, so the contract never promised a format the app couldn't read.
- **"A parent is delivered when its last child is" broke under out-of-order delivery.** With the last child delivered and an earlier one still open, the parent would read as delivered while work remained. A parent is now delivered once every child is, in the week the last of them lands — identical in the normal case. CONTEXT.md and the format were updated to match.
- **The Area gutter assumed every row is drawn.** `bands` are spans over `plan.rows`; with folding, the rows on screen are a subset. Resolved by deriving spans in `visibleRows` (F11), not by teaching C3 to subtract hidden rows.
- **The old fold tension said fold "has nowhere honest to persist".** Parent fold answers it — per-plan state beside the Library — so the tension was rewritten to its remaining half (Areas).
- **`buildPlan` stops mirroring source order.** `rows` was `raw.features.map(...)`, index-parallel with the file; banding makes it a stable sort by first-appearance of Area. Nothing depends on the old invariant (Milestones join by name, export re-serializes from the raw model) — named here because it is the kind of quiet break that bites later.
- **"Reuse burndown-chart's auth" would have broken F19.** Its ID-token check fits, but its session slides 30 days on every use ("a chart in weekly use never signs out"), so a departed Colleague in monthly use would never be asked Google again. The token check is copied; the session is fixed at 7 days.
- **The walk-through said "delete with a confirmation"; the app archives with Undo.** There was no delete to extend. A shared Library archives too, Creator-only, kept 30 days — one word and one feel in both Libraries. `Archive` added to CONTEXT.md.
- **Fold state lived inside each plan's Library entry.** Shared as-is, one Colleague unfolding a Feature would unfold it for all. It moves to the browser, keyed by plan id.
- **F16's 2 s was unreachable as first designed.** A WebSocket notices a silent drop (dead Wi-Fi, a closed lid) only at a TCP timeout, minutes later. The budget exposed it; a 2 s heartbeat was added to C7 and C8.

---

## How to keep this honest

- When a new ADR lands → add its components to §3/§Components and re-score affected rows.
- When a spike / measurement returns numbers → update §7 `Target` / `Watched on`.
- WHATs (§1) change rarely; HOWs (§2) change per release; the cascade (§3) is recomputed when either side changes.
- If a section becomes empty after edits, delete it — empty sections lie.
