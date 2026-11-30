import test from 'node:test';
import assert from 'node:assert/strict';
import {league,validTeam,points,isOpen} from './lib/league.js';
import {signSession,session} from './lib/server.js';

test('rosa e validazione della formazione', () => {
  assert.equal(league.players.length,19);
  assert.equal(validTeam({players:[1,2,19],captain:19}),true);
  assert.equal(validTeam({players:[1,1,2],captain:2}),false);
  assert.equal(validTeam({players:[1,2,20],captain:2}),false);
  assert.equal(validTeam({players:[1,2,3],captain:4}),false);
});

test('punteggio, capitano e chiusura', () => {
  const old = league.event.closesAt;
  league.event.closesAt = '2027-01-01T10:00:00+01:00';
  league.scores[1] = 4;
  league.scores[2] = 3;
  try {
    assert.equal(isOpen(Date.parse('2027-01-01T08:59:59Z')),true);
    assert.equal(isOpen(Date.parse('2027-01-01T09:00:00Z')),false);
    assert.equal(points({players:[1,2,3],captain:1}),11);
  } finally {
    league.event.closesAt = old;
    delete league.scores[1];
    delete league.scores[2];
  }
});

test('sessione Discord firmata', () => {
  Object.assign(process.env,{APP_URL:'https://example.com',DISCORD_CLIENT_ID:'test',DISCORD_CLIENT_SECRET:'test',SESSION_SECRET:'x'.repeat(40)});
  const user = {id:'123456789012345678',name:'Test'};
  const token = signSession(user);
  assert.deepEqual(session({headers:{cookie:'fr_session=' + token}}),user);
  assert.equal(session({headers:{cookie:'fr_session=' + token + 'x'}}),null);
});
