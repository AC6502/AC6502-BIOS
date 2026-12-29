# name: a comparison keeps its own sign when its right side has a comparison or a trig function in it
# README: "Comparisons = <> < > <= >= work on numbers and strings ... relational
#          comparisons return -1 (true) or 0 (false)"
#
# The sign was kept in one place while the right side was worked out, and an
# inner comparison, or SIN, COS or TAN, left its own there. 3>(1=1) was then
# worked out as 3=(1=1). Each line gives a wrong answer that way.
10 F=0
20 IF (0<>(1=2))<>0 THEN F=1:PRINT "FAIL 1"
30 IF NOT (3>(1=1)) THEN F=1:PRINT "FAIL 2"
40 IF 1<(2>1) THEN F=1:PRINT "FAIL 3"
50 X=255:P=1:IF X<>255*(1-(P=0)) THEN F=1:PRINT "FAIL 4"
60 A=0:IF (1<2)=(2<3) THEN A=1
70 IF A=0 THEN F=1:PRINT "FAIL 5"
80 IF ("A"<"B")<>("C">"B") THEN F=1:PRINT "FAIL 6"
90 A=(0.5<SIN(1)):B=(0.5>SIN(1)):IF A<>-1 OR B<>0 THEN F=1:PRINT "FAIL SIN";A;B
100 A=(0.5>COS(2)):B=(0.5<COS(2)):IF A<>-1 OR B<>0 THEN F=1:PRINT "FAIL COS";A;B
110 A=(0.5>TAN(2)):B=(0.5<TAN(2)):C=(2>TAN(1)):IF A<>-1 OR B<>0 OR C<>-1 THEN F=1:PRINT "FAIL TAN";A;B;C
120 IF (5>=((1=1)+6))<>-1 THEN F=1:PRINT "FAIL 7"
130 IF F=0 THEN PRINT "PASS"
