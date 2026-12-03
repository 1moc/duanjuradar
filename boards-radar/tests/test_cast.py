import json
import unittest

from radar.local_edition import cast_index
from radar.sources.hongguo.parse import ParseError, parse_actor_page, parse_detail_page


BASE = 'https://hongguoduanju.com'


def page(route, payload):
    data = json.dumps({'loaderData': {route: payload}}, ensure_ascii=False)
    return '<script>window._ROUTER_DATA = ' + data + '</script>'


class CastTests(unittest.TestCase):
    def test_detail_actor_roles_and_confirmed_player(self):
        record = {'series_id': '123', 'celebrities': [
            {'nickname': '甲', 'celebrity_id': '10', 'sub_title': '饰 王妈'},
            {'nickname': '甲', 'celebrity_id': '10', 'sub_title': '饰 王妈'},
            {'nickname': '演员', 'is_label': True},
        ]}
        html = page('detail', {'seriesDetail': record})
        detail = parse_detail_page(html + '<a href="/player/123">观看</a>')
        self.assertEqual(detail['credits'], [dict(name='甲', id='10', role='王妈', profile_url=BASE+'/character/10')])
        self.assertEqual(detail['watch_url'], BASE+'/player/123')
        self.assertIsNone(parse_detail_page(html+'<a href="/player/1234">其他剧</a>')['watch_url'])

    def test_actor_page_identity_and_role(self):
        html = page('character', {'person_id': '10', 'userInfo': {'user_name': '甲'},
                    'videoList': [{'series_id': '123', 'series_title': '样剧',
                                   'celebrities': [{'nickname': '甲', 'celebrity_id': '10', 'sub_title': '饰演 小王'}]}]})
        self.assertEqual(parse_actor_page(html, '10', BASE)['works'][0]['roles'], ['小王'])
        with self.assertRaises(ParseError):
            parse_actor_page(html, '20', BASE)

    def test_historical_names_and_multiple_roles(self):
        meta = {'a': [{'name': '甲', 'id': '10', 'role': '甲一'}, {'name': '甲', 'id': '10', 'role': '甲二'}],
                'b': [{'name': '甲'}], 'c': [{'name': '乙', 'id': '20'}, {'name': '乙', 'id': '21'}],
                'd': [{'name': '乙'}]}
        index = cast_index(meta)
        self.assertEqual(index['byTitle']['a'], ['hg-10'])
        self.assertEqual(index['actors']['hg-10']['works'], {'a': ['甲一','甲二'], 'b': []})
        self.assertEqual(index['byTitle']['d'], ['name-乙'])
