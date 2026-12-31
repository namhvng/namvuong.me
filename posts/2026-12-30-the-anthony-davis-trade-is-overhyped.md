---
date: 2026-12-30 21:50
tags: warriors, nba, predictions
subtitle: Golden State finally got the star it always wanted. The standings may hardly show it.
---

# The Anthony Davis Trade Is Overhyped

<figure>
<img src="/images/cover-ad-warriors.jpg" alt="Painted illustration of Anthony Davis in a Golden State Warriors uniform, holding a basketball against a dark blue background.">
<figcaption>Illustration</figcaption>
</figure>

The Warriors are [trading Draymond Green, Kristaps Porziņģis, Moses Moody and an unprotected 2032 first-round pick for Anthony Davis](https://www.espn.com/nba/story/_/id/50911368/sources-anthony-davis-warriors-wiz-get-draymond-green). Within hours, sportsbooks [cut their title odds from 50-1 to 18-1](https://www.covers.com/industry/anthony-davis-trade-sparks-sharp-shortening-of-warriors-nba-title-odds-dec-29-2026).

It looks really good. Curry, Davis, and Jimmy Butler on his way back.

But in the regular season, I don't think Golden State gets that much better. I've been building a model of this team, and I ran the trade through it before Davis has played a single game here.

It says the trade is worth about two wins. If you want to see the entire model, [the full 55-page paper is here](/research/the-anthony-davis-experiment.pdf).

So I'm writing down three predictions now. In April we can all see whether the model was any good.

## Two wins

I simulated the rest of the season 20,000 times with the trade and 20,000 times without it, with the same luck in both.

| | With Davis | Without the trade |
|---|---|---|
| Average wins | 44.2 | 42.4 |
| Make the playoffs | 61% | 50% |
| Top-six seed | 29% | 19% |
| Win the title | 4.1% | 1.3% |

That is the whole regular-season case. 44-38 instead of 42-40.

![Two overlapping curves of simulated Warriors win totals. The average is 42 wins without the trade and 44 with Anthony Davis.](/images/cover-ad-trade.jpg)

The range on that gain runs from about one win worse to four and a half better. There is roughly a one-in-five chance the Warriors are no better for it this season.

One sportsbook half agrees with me. BetOnline moved the Warriors from 50-1 to 18-1 to win the title and, at the same time, [from −200 to −170 to make the playoffs](https://www.sportsgrid.com/nba/article/warriors-nba-title-odds-jump-from-50-1-to-18-1-after-anthony-davis-trade-tying-lakers). That is the wrong direction. −170 implies about 63% before the book takes its cut. I have it at 61%.

## Why only two

**He replaces minutes. He doesn't add them.** Davis is a real upgrade on what went out. My ratings have him at +3.1 points per 100 possessions and this season's Draymond at −1.6. Porziņģis and Moody haven't played a game this season. But it is still one player, about 33 minutes a night, on the nights he plays.

**He has to play.** Since 2020-21, Davis has played 59% of his team's games. My model gives him 76%, closer to this season, when he has played 27 of 33, than to that history. It is the optimistic read.

**Trades rarely deliver in full.** I tested this method on 174 in-season roster shake-ups since 2019-20. On average, 60% to 75% of the predicted gain showed up on the floor. Some blow past the forecast. Butler's arrival here in 2025 did. Davis's move to Dallas that same week went the other way. Each dot below is one of those shake-ups, the 166 that had 20 games left to measure.

![Scatter of 166 past roster changes, forecast against result over the next 20 games. Butler to the Warriors beat its forecast and Davis to Dallas fell short.](/images/ad-trade-track-record.svg)

**The defense might not change much.** One-on-one, Davis is a better rim defender than Draymond. Over four seasons opponents have shot 54.6% at the rim against him and 60.8% against Draymond. But his teams have allowed almost the same accuracy at the rim with him on the floor as with him off it: 64.2% and 64.7%.

## The three predictions

Each one has a range and a rival. The rival is the simple forecast, the one you would make without a model. Whichever lands closer wins the round.

![The three predictions, each with the model's call, its 80% range and the simple forecast it is up against.](/images/ad-trade-predictions.svg)

1. **The Warriors finish 44-38.** That is 28-21 over the last 49 games. The 80% range is 37 to 51 wins. The simple forecast is their current pace, 40-42. At 43 wins or more, the model was closer. At 41 or fewer, the pace was.
2. **Davis plays 30 of his first 40 games as a Warrior.** The range is 23 to 37. The simple forecast is 24, his rate since 2020-21. At 28 or more, the model was closer.
3. **The minutes without Curry stop being a disaster.** With Curry off the floor, the Warriors have been outscored by 6.5 points per 100 possessions. Over those same 40 games I have that at −3, with a range of −9 to +3. The simple forecast is no change. Anything better than −4.75 goes to the model.

The 40 games start with Davis's first game, which [the Warriors expect to be Saturday against Brooklyn](https://www.espn.com/nba/story/_/id/50927071/warriors-expect-anthony-davis-make-debut-saturday-vs-nets). On that schedule they end March 27. The regular season ends April 11. A game counts for Davis if he plays in it. The third one counts every possession Curry is off the floor, including games he misses. A finish of exactly 42 wins or 27 games is a push.

**The verdict, set in advance:** the model performed if it wins two of the three rounds and at least two results land inside its ranges. I'll grade it here on April 12.

## Could it be a lot better?

Yes. Everything has to go right.

![Average wins as good breaks are added one at a time, from 44 in the base forecast to 51 with everything at its best.](/images/ad-trade-ceiling.svg)

If Davis and Curry stay healthy, Butler comes back early and close to his old self, Davis plays like it's 2023-24, the two stars fit better than their ratings say, and the bench minutes go to the right people, the Warriors average 49 wins. Push every one of those to its limit and it is 51.

In 20,000 simulated seasons, not one had even the 49-win version come together. Each piece of luck in it is somewhere between a 5% and a 23% shot on its own.

## What the trade is actually for

The playoffs.

My title odds go from 1.3% to 4.1%. That is three times better, and it is still about 1 in 24. The books moved the same way, from just under 2% to 5.3% at 18-1.

That is what they are really buying. Not a better January. A puncher's chance in May, while Curry is still Curry.

Just don't expect the standings to look much different.

## The fine print

- Everything here was fixed on December 30, using games through December 28, when the Warriors were 16-17 with 49 to play.
- The trade was agreed when I wrote this and became official later on December 30. The numbers above assume the deal as completed.
- The model rates every player from four seasons of possession data, then plays out the remaining schedule 20,000 times. The method, the tests and the limits are in [the full paper](/research/the-anthony-davis-experiment.pdf).
- The one thing nobody can grade is the two wins. The season without the trade never gets played, so we will never know what it was really worth.
