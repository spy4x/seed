-- #806: Chinese and Japanese posts got a reading time far too short. These languages put no spaces
-- between words, so counting words by spaces made a whole Chinese paragraph one or two "words".
-- The renderer's `readingMinutes` (`@spy4x/platform/universal/text`, since 1.127.0) counts their
-- characters instead, and the link-preview card prints its number; the page and the index read
-- this column. The column now counts the same way, so the three agree.
--
-- The rule, as in the renderer: Chinese and Japanese characters (JavaScript's
-- `[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}]`, written out below as code-point ranges) are
-- counted one by one; the rest of the text counts its words, runs of what JavaScript's `\S`
-- matches. 230 words take a minute; so do 650 characters of a text with any kana (Japanese) and
-- 450 of any other (Chinese). The renderer measured those rates on Seed's 22 Japanese and Chinese
-- posts against their English originals. Rounded, at least one minute.
--
-- Setting the expression rewrites the table under a lock: a few hundred small rows, well under a
-- second, while the API is stopped (docs/handoff.md). Running it again sets the same expression.
CREATE OR REPLACE FUNCTION blog_reading_minutes(body TEXT) RETURNS INT4
LANGUAGE sql IMMUTABLE PARALLEL SAFE
RETURN (
    WITH cjk(pattern) AS (VALUES (
        '[·̣̅⺀-⺙⺛-⻳⼀-⿕⿰-⿿、-〃'
        '々-】〓-〟〡-〭〰-〵〷-〿ぁ-ゖ'
        '゙-ヿ㆐-㆟㇀-㇥㇯-ㇿ㈠-㉇㊀-㊰'
        '㋀-㋋㋐-㍰㍻-㍿㏠-㏾㐀-䶿一-鿿'
        '꜀-꜇豈-舘並-龎﹅-﹆｡-ﾟ'
        '\U00016fe2-\U00016fe3\U00016ff0-\U00016ff1\U0001aff0-\U0001aff3\U0001aff5-\U0001affb'
        '\U0001affd-\U0001affe\U0001b000-\U0001b122\U0001b132\U0001b150-\U0001b152\U0001b155'
        '\U0001b164-\U0001b167\U0001d360-\U0001d371\U0001f200\U0001f250-\U0001f251'
        '\U00020000-\U0002a6df\U0002a700-\U0002b739\U0002b740-\U0002b81d\U0002b820-\U0002cea1'
        '\U0002ceb0-\U0002ebe0\U0002ebf0-\U0002ee5d\U0002f800-\U0002fa1d\U00030000-\U0003134a\U00031350-\U000323af]'
    ))
    SELECT GREATEST(1, round((
        regexp_count(
            regexp_replace(body, pattern, ' ', 'g'),
            '[^\t\n\v\f\r    -     　﻿]+'
        )
        + regexp_count(body, pattern) * 230.0 / CASE
            WHEN body ~ ('[ぁ-ゖゝ-ゟァ-ヺヽ-ヿㇰ-ㇿ'
                '㋐-㋾㌀-㍗ｦ-ｯｱ-ﾝ\U0001aff0-\U0001aff3'
                '\U0001aff5-\U0001affb\U0001affd-\U0001affe\U0001b000-\U0001b122\U0001b132'
                '\U0001b150-\U0001b152\U0001b155\U0001b164-\U0001b167\U0001f200]')
            THEN 650 ELSE 450 END
    ) / 230.0))::int4
    FROM cjk
);

ALTER TABLE blog_posts ALTER COLUMN reading_minutes SET EXPRESSION AS (blog_reading_minutes(body_md));
